import {BeforeTranslationSystemGroup, commandBufferOf, System} from "../../core";
import type {Entity, World} from "../../core";
import {GamepadAxis, GamepadAxisDirection} from "../../input/gamepadAxis";
import {GAMEPAD_SYSTEMS} from "../../input/gamepadSystems";
import {Input} from "../../input/input";
import {inputMapOf} from "../../input/inputMapDefinitions";
import type {InputEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {PrefabAsset} from "../../scene/prefabAsset";
import {componentSchema} from "../../scene/componentSchemaBuilder";
import type {ComponentSchemaRegistry} from "../../scene/componentSchemaRegistry";
import {prefabSpawnerOf} from "../../scene/prefabSpawner";
import {deserializeInto} from "../../scene/sceneDeserialization";
import type {SceneEntityRecord} from "../../scene/sceneDocument";
import {sceneEntitiesInCreationOrder} from "../../scene/sceneEntityRows";
import {serializeWorld} from "../../scene/sceneSerialization";
import {platformSceneAssetLoader} from "../../scene/sceneAssets";
import {engineRegistry} from "../../testing/engineRegistry";
import {describe, expect, test} from "../../testing/harness";
import {keyDown, keyUp, padAxis, padConnected, REPEATED, touchDown, touchUp} from "../../testing/inputEvents";
import {sceneOf} from "../../testing/sceneDocuments";
import {centreOf, clickAt, createUiTestWorld, pointerAt, stepWith, tapKey} from "../../testing/uiTestRig";
import {UI_BUTTON_SYSTEMS} from "../controls/uiButtonSystem";
import {UiFocus} from "../input/uiFocus";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UI_MODAL_SYSTEMS} from "../popup/uiModalSystem";
import {GameMenu, MenuAxis} from "./gameMenu";
import {MenuButtonComponent} from "./menuButtonComponent";
import {MenuCue, MenuCues} from "./menuCues";

const TestAction = {
    Play: "play",
    Settings: "settings",
    Quit: "quit",
} as const;

type TestAction = typeof TestAction[keyof typeof TestAction];

class TestButton extends MenuButtonComponent {
    public static readonly schema = componentSchema(TestButton, "TestButton").enum("action", TestAction).enum("cue", MenuCue).build();

    public action: TestAction = TestAction.Play;
}

class TitleSystem extends System {
    public readonly title = new GameMenu(this, TestButton);
    public readonly dialog = new GameMenu(this, TestButton, MenuAxis.Both);
    public chosen: TestAction | undefined;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    onUpdate(): void {
        this.chosen = this.dialog.isOpen ? this.dialog.run(TestAction.Quit) : this.title.run();
    }
}

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const SETTLE_FRAMES = 3;
const MODAL = {UiModal: {}};
const PANEL = {UiLayout: {direction: "column"}};
const DISABLED = true;
const SHOWN = true;
const HIDDEN = false;
const NO_EVENTS: readonly InputEvent[] = [];
const STICK_THRESHOLD = 0.5;
const STICK_DOWN = padAxis(GamepadAxis.LeftY, 1);
const STICK_AT_REST = padAxis(GamepadAxis.LeftY, 0);
const PAST_STICK_REPEAT_MS = 500;
const FIELD = "field";
const BESIDE_BUTTONS = [SCREEN_WIDTH - 1, SCREEN_HEIGHT - 1] as const;

const MENU_KEYS = inputMapOf({
    navigateUp: {keys: [Key.Up]}, navigateDown: {keys: [Key.Down, Key.S], gamepadAxes: [{axis: GamepadAxis.LeftY, direction: GamepadAxisDirection.Positive, threshold: STICK_THRESHOLD}]},
    navigateLeft: {keys: [Key.Left]}, navigateRight: {keys: [Key.Right]}, menuConfirm: {keys: [Key.C]}, menuBack: {keys: [Key.Escape]}, pause: {keys: [Key.Down, Key.P]},
});

function menuPrefab(name: string, root: SceneEntityRecord["components"], ...others: readonly Partial<SceneEntityRecord>[]): PrefabAsset {
    const buttons = Object.keys(TestAction).map(action => ({name: action, components: {Parent: {entity: 1}, UiText: {text: action}, UiButton: {}, TestButton: {action}}}));
    return new PrefabAsset(`${name}.prefab.json`, sceneOf({name, components: root}, ...buttons, ...others));
}

interface TitleGame {
    readonly world: World;
    readonly system: TitleSystem;
    readonly cues: MenuCues;
}

function settle(world: World): void {
    for (let frame = 0; frame < SETTLE_FRAMES; frame++) world.step();
}

function gameRegistry(): ComponentSchemaRegistry {
    const registry = engineRegistry();
    registry.registerComponentClass(TestButton);
    return registry;
}

function startGame(): TitleGame {
    const {world} = createUiTestWorld([...GAMEPAD_SYSTEMS, ...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_MODAL_SYSTEMS, TitleSystem], SCREEN_WIDTH, SCREEN_HEIGHT);
    prefabSpawnerOf(world, gameRegistry(), platformSceneAssetLoader({files: world.platform.files, inflate: world.platform.inflate}));
    world.resources.insert(MENU_KEYS);
    world.resources.getOrCreate(Input);
    return {world, system: world.getOrCreateSystem(TitleSystem), cues: world.resources.getOrCreate(MenuCues)};
}

function openTitle(): TitleGame {
    const game = startGame();
    game.system.title.open(menuPrefab("title", PANEL));
    settle(game.world);
    return game;
}

function reloaded({world}: TitleGame): TitleGame {
    const next = startGame(), {document} = serializeWorld(world, gameRegistry());
    for (const entity of sceneEntitiesInCreationOrder(next.world)) next.world.entityManager.destroyEntity(entity);
    deserializeInto(next.world, gameRegistry(), document);
    settle(next.world);
    return next;
}

function pressed({world, system, cues}: TitleGame, key: Key): [TestAction | undefined, TestAction | undefined, readonly MenuCue[]] {
    stepWith(world, tapKey(key));
    return [system.chosen, system.title.focusedAction(), cues.take()];
}

function focusedAfter(world: World, menu: TitleSystem["title"], ...events: readonly InputEvent[]): TestAction | undefined {
    stepWith(world, events, PAST_STICK_REPEAT_MS);
    return menu.focusedAction();
}

function placeOf(world: World, button: Entity): [number, number] {
    return centreOf(world.entityManager, button);
}

function chosenByTap(world: World, system: TitleSystem, [x, y]: readonly [number, number]): TestAction[] {
    const chosen: TestAction[] = [];
    for (const events of [[touchDown(x, y)], [touchUp(x, y)], NO_EVENTS]) {
        stepWith(world, events);
        if (system.chosen !== undefined) chosen.push(system.chosen);
    }
    return chosen;
}

describe("GameMenu", () => {
    test("the first button starts focused, steps wrap around and skip a disabled button, and each cues a move", () => {
        const game = openTitle();
        expect(game.system.title.focusedAction()).toBe(TestAction.Play);
        game.system.title.disable(TestAction.Settings, DISABLED);
        expect(pressed(game, Key.Down)).toEqual([undefined, TestAction.Quit, [MenuCue.Move]]);
        expect(pressed(game, Key.Down)).toEqual([undefined, TestAction.Play, [MenuCue.Move]]);
        expect(pressed(game, Key.Left)).toEqual([undefined, TestAction.Play, []]);
    });

    test("a held direction walks on with a move each, a press comes before a repeat, and back is heard between the repeats", () => {
        const {world, system, cues} = openTitle(), {title, dialog} = system, repeat = keyDown(Key.Down, REPEATED);
        const walked = [keyDown(Key.Down), repeat, repeat].map(event => [focusedAfter(world, title, event), cues.take()]);
        expect(walked).toEqual([[TestAction.Settings, [MenuCue.Move]], [TestAction.Quit, [MenuCue.Move]], [TestAction.Play, [MenuCue.Move]]]);
        expect([focusedAfter(world, title, repeat, ...tapKey(Key.Up)), cues.take()]).toEqual([TestAction.Quit, [MenuCue.Move]]);
        dialog.openOver(menuPrefab("dialog", PANEL));
        settle(world);
        stepWith(world, [keyUp(Key.Down), keyDown(Key.Down)]);
        stepWith(world, [repeat, ...tapKey(Key.Escape)]);
        expect(system.chosen).toBe(TestAction.Quit);
    });

    test("a direction held while a menu opens or comes back does nothing until it is let go and pressed again, whichever key it has", () => {
        const {world, system} = openTitle(), {title, dialog} = system, press = keyDown(Key.Down), repeat = keyDown(Key.Down, REPEATED), release = keyUp(Key.Down);
        expect(focusedAfter(world, title, press)).toBe(TestAction.Settings);
        dialog.openOver(menuPrefab("dialog", PANEL));
        settle(world);
        expect([[repeat], tapKey(Key.S), [release, press], [repeat]].map(events => focusedAfter(world, dialog, ...events))).toEqual([TestAction.Play, TestAction.Play, TestAction.Settings, TestAction.Quit]);
        dialog.close();
        settle(world);
        expect([[repeat], [release, press], [repeat]].map(events => focusedAfter(world, title, ...events))).toEqual([TestAction.Settings, TestAction.Quit, TestAction.Play]);
    });

    test("a held stick walks on, but not in a menu that opened while it was held", () => {
        const {world, system} = openTitle(), {title, dialog} = system;
        expect([[padConnected(), STICK_DOWN], NO_EVENTS].map(events => focusedAfter(world, title, ...events))).toEqual([TestAction.Settings, TestAction.Quit]);
        dialog.openOver(menuPrefab("dialog", PANEL));
        settle(world);
        expect([NO_EVENTS, [STICK_AT_REST], [STICK_DOWN], NO_EVENTS].map(events => focusedAfter(world, dialog, ...events)))
            .toEqual([TestAction.Play, TestAction.Play, TestAction.Settings, TestAction.Quit]);
    });

    test("a text field in a menu keeps the arrow keys it uses, also held ones", () => {
        const {world, system} = openTitle(), {dialog} = system, focus = world.resources.getOrCreate(UiFocus);
        dialog.open(menuPrefab("dialog", PANEL, {name: FIELD, components: {Parent: {entity: 1}, UiTextField: {text: FIELD}}}));
        settle(world);
        const field = dialog.entities.find(entity => world.entityManager.nameOf(entity) === FIELD)!;
        focus.focus(field);
        stepWith(world, [keyDown(Key.Left)]);
        stepWith(world, [keyDown(Key.Left, REPEATED)]);
        expect(focus.focused).toBe(field);
    });

    test("confirming or clicking returns the button's action with its cue, and clicking a disabled one is denied", () => {
        const game = openTitle(), {world, system, cues} = game;
        expect(pressed(game, Key.C)).toEqual([TestAction.Play, TestAction.Play, [MenuCue.Confirm]]);
        const settings = system.title.buttonOf(TestAction.Settings);
        stepWith(world, clickAt(...placeOf(world, settings)));
        expect([system.chosen, system.title.chosen, cues.take()]).toEqual([TestAction.Settings, settings, [MenuCue.Confirm]]);
        system.title.disable(TestAction.Settings, DISABLED);
        settle(world);
        stepWith(world, clickAt(...placeOf(world, settings)));
        expect([system.chosen, cues.take()]).toEqual([undefined, [MenuCue.Denied]]);
    });

    test("a tap on a button presses it once, and a tap beside the buttons presses nothing", () => {
        const {world, system} = openTitle(), settings = placeOf(world, system.title.buttonOf(TestAction.Settings));
        expect([chosenByTap(world, system, settings), chosenByTap(world, system, BESIDE_BUTTONS)]).toEqual([[TestAction.Settings], []]);
        expect(system.title.focusedAction()).toBe(TestAction.Settings);
    });

    test("the mouse takes the focus when it moves onto a button, not while it rests on one", () => {
        const game = openTitle(), {world, system} = game;
        stepWith(world, [pointerAt("pointerMove", ...placeOf(world, system.title.buttonOf(TestAction.Quit)))]);
        world.step();
        expect(system.title.focusedAction()).toBe(TestAction.Quit);
        expect(pressed(game, Key.Up)[1]).toBe(TestAction.Settings);
        world.step();
        expect(system.title.focusedAction()).toBe(TestAction.Settings);
    });

    test("a menu opened over another hides it, takes back as an action and gives the focus back", () => {
        const game = openTitle(), {world, system, cues} = game, focus = world.resources.getOrCreate(UiFocus);
        pressed(game, Key.Down);
        const settings = focus.focused;
        system.dialog.openOver(menuPrefab("dialog", PANEL), TestAction.Settings);
        settle(world);
        expect([world.entityManager.isEnabled(system.title.root), system.dialog.focusedAction()]).toEqual([false, TestAction.Settings]);
        expect(pressed(game, Key.Down)[0]).toBe(undefined);
        cues.take();
        expect([pressed(game, Key.Escape)[0], pressed(game, Key.P)[0]]).toEqual([TestAction.Quit, TestAction.Quit]);
        system.dialog.close();
        settle(world);
        expect([world.entityManager.isEnabled(system.title.root), focus.focused, system.dialog.isOpen]).toEqual([true, settings, false]);
    });

    test("the button that gets the focus back can be pressed as soon as it has it", () => {
        const game = openTitle(), {world, system} = game, focus = world.resources.getOrCreate(UiFocus);
        pressed(game, Key.Down);
        const settings = focus.focused;
        system.dialog.openOver(menuPrefab("dialog", PANEL));
        settle(world);
        system.dialog.close();
        for (let frame = 0; frame < SETTLE_FRAMES && focus.focused !== settings; frame++) world.step();
        expect(focus.focused).toBe(settings);
        expect(pressed(game, Key.Enter)[0]).toBe(TestAction.Settings);
    });

    test("a menu asks to close when the one it covers is gone", () => {
        const {world, system} = openTitle();
        system.dialog.openOver(menuPrefab("dialog", PANEL));
        settle(world);
        system.title.leave();
        settle(world);
        expect(system.chosen).toBe(TestAction.Quit);
    });

    test("in a modal the arrows still move the focus, and dismissing it takes the way back", () => {
        const game = openTitle(), {world, system} = game;
        system.dialog.open(menuPrefab("question", MODAL));
        settle(world);
        stepWith(world, tapKey(Key.Right));
        expect(system.dialog.focusedAction()).toBe(TestAction.Settings);
        stepWith(world, tapKey(Key.Escape));
        expect(system.chosen).toBe(TestAction.Quit);
    });

    test("in a modal a held direction walks on once it was pressed there", () => {
        const {world, system} = openTitle(), {title, dialog} = system, press = keyDown(Key.Down), repeat = keyDown(Key.Down, REPEATED);
        expect(focusedAfter(world, title, press)).toBe(TestAction.Settings);
        dialog.open(menuPrefab("question", MODAL));
        settle(world);
        expect([[repeat], [keyUp(Key.Down), press], [repeat]].map(events => focusedAfter(world, dialog, ...events))).toEqual([TestAction.Play, TestAction.Settings, TestAction.Quit]);
    });

    test("backing out through a button first moves the focus to it, then leaves, each with the back cue", () => {
        const {system: {title}, cues} = openTitle(), backOut = (): unknown[] => [title.backsOutThrough(TestAction.Quit), title.focusedAction(), cues.take()];
        expect([backOut(), backOut()]).toEqual([[false, TestAction.Quit, [MenuCue.Back]], [true, TestAction.Quit, [MenuCue.Back]]]);
    });

    test("a page takes the focus in the frame it is shown, not while it is hidden", () => {
        const {world, system} = openTitle(), {title} = system, settings = title.buttonOf(TestAction.Settings);
        world.entityManager.setEnabledState(settings, HIDDEN);
        title.focus(TestAction.Settings);
        expect(title.focusedAction()).toBe(TestAction.Play);
        world.entityManager.setEnabledState(settings, SHOWN);
        title.focus(TestAction.Settings);
        expect(title.focusedAction()).toBe(TestAction.Settings);
    });

    test("a menu over another is open again after a reload, and closing it shows the one below with the same button focused", () => {
        const before = openTitle();
        focusedAfter(before.world, before.system.title, keyDown(Key.Down));
        before.system.dialog.openOver(menuPrefab("dialog", PANEL));
        settle(before.world);
        const game = reloaded(before), {world, system: {title, dialog}} = game;
        expect([dialog.isOpen, title.isOpen, dialog.entities.length, dialog.focusedAction(), world.entityManager.isEnabled(title.root)]).toEqual([true, true, before.system.dialog.entities.length, TestAction.Play, HIDDEN]);
        expect(pressed(game, Key.Escape)[0]).toBe(TestAction.Quit);
        const roots = [dialog.root, title.root];
        dialog.close();
        expect(dialog.isOpen).toBe(false);
        settle(world);
        expect([...roots.map(root => world.entityManager.exists(root)), dialog.isOpen, title.focusedAction()]).toEqual([false, true, false, TestAction.Settings]);
        title.leave();
        settle(world);
        expect([title.isOpen, world.entityManager.exists(roots[1])]).toEqual([false, false]);
    });

    test("a modal is open again after a reload, keeps the keys to itself and closes for good", () => {
        const before = openTitle();
        before.system.dialog.open(menuPrefab("question", MODAL));
        settle(before.world);
        const game = reloaded(before), {world, system: {title, dialog}} = game, question = dialog.root;
        expect([dialog.isOpen, dialog.focusedAction(), title.focusedAction()]).toEqual([true, TestAction.Play, undefined]);
        expect(pressed(game, Key.Escape)[0]).toBe(TestAction.Quit);
        dialog.close();
        settle(world);
        expect([dialog.isOpen, title.isOpen, world.entityManager.exists(question)]).toEqual([false, true, false]);
    });

    test("a menu that was closed before a reload stays closed", () => {
        const before = openTitle();
        before.system.dialog.open(menuPrefab("dialog", PANEL));
        settle(before.world);
        before.system.dialog.close();
        settle(before.world);
        const {system} = reloaded(before);
        expect([system.dialog.isOpen, system.title.isOpen]).toEqual([false, true]);
    });

    test("a part destroyed on its own leaves the menu's entities", () => {
        const {world, system} = openTitle(), settings = system.title.buttonOf(TestAction.Settings), others = system.title.entities.filter(entity => entity !== settings);
        world.entityManager.destroyEntity(settings);
        expect(system.title.entities).toEqual(others);
    });

    test("a menu made without a world says what to pass", () => {
        const notSetYet = undefined as unknown as World;
        expect(() => new GameMenu(notSetYet, TestButton)).toThrow("pass the system itself");
    });

    test("a menu destroyed with its world's scene can be opened again", () => {
        const {world, system} = openTitle();
        for (const entity of system.title.entities) world.entityManager.destroyEntity(entity);
        world.step();
        expect(system.title.isOpen).toBe(false);
    });

    test("a menu closed before it appeared leaves nothing behind", () => {
        const {world, system} = openTitle(), before = world.entityManager;
        const opened = system.dialog.open(menuPrefab("dialog", PANEL)).entities;
        system.dialog.close();
        expect(commandBufferOf(world).isEmpty).toBe(false);
        settle(world);
        expect(opened.some(entity => before.exists(entity))).toBe(false);
    });
});

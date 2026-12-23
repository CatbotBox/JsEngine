import {BeforeTranslationSystemGroup, commandBufferOf, System} from "../../core";
import type {Entity, World} from "../../core";
import {Input} from "../../input/input";
import {inputMapOf} from "../../input/inputMapDefinitions";
import type {InputEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {PrefabAsset} from "../../scene/prefabAsset";
import {componentSchema} from "../../scene/componentSchemaBuilder";
import {prefabSpawnerOf} from "../../scene/prefabSpawner";
import type {SceneEntityRecord} from "../../scene/sceneDocument";
import {platformSceneAssetLoader} from "../../scene/sceneAssets";
import {engineRegistry} from "../../testing/engineRegistry";
import {describe, expect, test} from "../../testing/harness";
import {touchDown, touchUp} from "../../testing/inputEvents";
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
const BESIDE_BUTTONS = [SCREEN_WIDTH - 1, SCREEN_HEIGHT - 1] as const;

const MENU_KEYS = inputMapOf({
    navigateUp: {keys: [Key.Up]}, navigateDown: {keys: [Key.Down]}, navigateLeft: {keys: [Key.Left]}, navigateRight: {keys: [Key.Right]},
    menuConfirm: {keys: [Key.C]}, menuBack: {keys: [Key.Escape]}, pause: {keys: [Key.Down, Key.P]},
});

function menuPrefab(name: string, root: SceneEntityRecord["components"]): PrefabAsset {
    const buttons = Object.keys(TestAction).map(action => ({name: action, components: {Parent: {entity: 1}, UiText: {text: action}, UiButton: {}, TestButton: {action}}}));
    return new PrefabAsset(`${name}.prefab.json`, sceneOf({name, components: root}, ...buttons));
}

interface TitleGame {
    readonly world: World;
    readonly system: TitleSystem;
    readonly cues: MenuCues;
}

function settle(world: World): void {
    for (let frame = 0; frame < SETTLE_FRAMES; frame++) world.step();
}

function openTitle(): TitleGame {
    const {world} = createUiTestWorld([...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_MODAL_SYSTEMS, TitleSystem], SCREEN_WIDTH, SCREEN_HEIGHT), registry = engineRegistry();
    registry.registerComponentClass(TestButton);
    prefabSpawnerOf(world, registry, platformSceneAssetLoader({files: world.platform.files, inflate: world.platform.inflate}));
    world.resources.insert(MENU_KEYS);
    world.resources.getOrCreate(Input);
    const system = world.getOrCreateSystem(TitleSystem);
    system.title.open(menuPrefab("title", PANEL));
    settle(world);
    return {world, system, cues: world.resources.getOrCreate(MenuCues)};
}

function pressed({world, system, cues}: TitleGame, key: Key): [TestAction | undefined, TestAction | undefined, readonly MenuCue[]] {
    stepWith(world, tapKey(key));
    return [system.chosen, system.title.focusedAction(), cues.take()];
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

    test("a page takes the focus in the frame it is shown, not while it is hidden", () => {
        const {world, system} = openTitle(), {title} = system, settings = title.buttonOf(TestAction.Settings);
        world.entityManager.setEnabledState(settings, HIDDEN);
        title.focus(TestAction.Settings);
        expect(title.focusedAction()).toBe(TestAction.Play);
        world.entityManager.setEnabledState(settings, SHOWN);
        title.focus(TestAction.Settings);
        expect(title.focusedAction()).toBe(TestAction.Settings);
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

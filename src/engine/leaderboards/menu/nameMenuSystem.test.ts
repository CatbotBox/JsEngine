import type {Component, ComponentCtor, Entity, World} from "../../core";
import {WorldSource} from "../../core/worldSource";
import {CoopMenuButton} from "../../coop/menu/coopMenuComponents";
import {GamepadAxis, GamepadAxisDirection} from "../../input/gamepadAxis";
import {GamepadButton} from "../../input/gamepadButton";
import {GAMEPAD_SYSTEMS} from "../../input/gamepadSystems";
import {Input} from "../../input/input";
import type {InputEvent} from "../../input/inputEvent";
import {inputMapOf} from "../../input/inputMapDefinitions";
import type {InputActionDefinition} from "../../input/inputMapDefinitions";
import {Key, keyForCharacter} from "../../input/key";
import {LAST_INPUT_DEVICE_SYSTEMS} from "../../input/lastInputDeviceSystems";
import {MemorySaveDataStore} from "../../saveData/memorySaveDataStore";
import {SaveData} from "../../saveData/saveData";
import {PrefabAsset} from "../../scene/prefabAsset";
import {prefabSpawnerOf} from "../../scene/prefabSpawner";
import {platformSceneAssetLoader} from "../../scene/sceneAssets";
import type {SceneAssetLoader} from "../../scene/sceneAssets";
import type {SceneEntityRecord} from "../../scene/sceneDocument";
import {engineRegistry} from "../../testing/engineRegistry";
import {describe, expect, test} from "../../testing/harness";
import {keyDown, keyUp, padAxis, padConnected, padDown, padUp, pointerMove, REPEATED, touchDown, touchUp} from "../../testing/inputEvents";
import {sceneOf} from "../../testing/sceneDocuments";
import {entitiesByName, reloadUiWorld} from "../../testing/reloadedUiWorld";
import {createUiTestWorld, stepWith, tapKey, typeText} from "../../testing/uiTestRig";
import type {UiTestWorld} from "../../testing/uiTestRig";
import {UI_BUTTON_SYSTEMS} from "../../ui/controls/uiButtonSystem";
import {GameMenu} from "../../ui/gameMenu/gameMenu";
import {MenuCue, MenuCues} from "../../ui/gameMenu/menuCues";
import {UiFocus} from "../../ui/input/uiFocus";
import {UI_INPUT_SYSTEMS} from "../../ui/input/uiInputSystems";
import {UiRect} from "../../ui/node/uiRect";
import {UiText} from "../../ui/node/uiText";
import {UiTreeIndex} from "../../ui/node/uiTreeIndex";
import {UiTextField} from "../../ui/textField/uiTextField";
import {ScriptedSite, testLeaderboardSettings} from "../leaderboardTestRig";
import {Leaderboards} from "../leaderboards";
import {NameMenuButton} from "./nameMenuComponents";
import {isNameMenuOpen, openNameMenu} from "./nameMenuState";
import {NAME_MENU_SYSTEMS} from "./nameMenuSystem";
import {NameMenuPhase, NameMenuWatch} from "./nameMenuWatch";

const SCREEN_WIDTH = 80;
const SCREEN_HEIGHT = 24;
const SETTLE_FRAMES = 4;
const STEP_MS = 10;
const HALF = 0.5;
const STICK_RIGHT = 1;
const PAST_STICK_REPEAT_MS = 500;
const FIELD = "field";
const NO_NAME = "";
const LONGEST_NAME = "Twelve chars";
const ROOT = {Parent: {entity: 1}};
const COLUMN = {UiLayout: {direction: "column"}};
const LETTER = "letter";
const LETTER_FILE = "letter.prefab.json";

function onPad(button: GamepadButton, ...keys: readonly Key[]): InputActionDefinition {
    return {gamepadButtons: [button], keys};
}

const MENU_KEYS = inputMapOf({
    navigateUp: onPad(GamepadButton.DPadUp, Key.W, Key.Up), navigateDown: onPad(GamepadButton.DPadDown, Key.S, Key.Down), navigateLeft: onPad(GamepadButton.DPadLeft, Key.A, Key.Left),
    navigateRight: {gamepadButtons: [GamepadButton.DPadRight], keys: [Key.D, Key.Right], gamepadAxes: [{axis: GamepadAxis.LeftX, direction: GamepadAxisDirection.Positive}]},
    menuConfirm: onPad(GamepadButton.South), menuBack: onPad(GamepadButton.East), pause: onPad(GamepadButton.Start, Key.Escape, Key.P), restart: onPad(GamepadButton.North, Key.R),
});

const LETTER_PREFAB = new PrefabAsset(LETTER_FILE, sceneOf({name: LETTER, components: {UiText: {}, UiSize: {widthMode: "fixed", width: 6}, UiButton: {}, NameMenuButton: {action: "Letter"}}}));

function choice(name: string, fields: Readonly<Record<string, string>>): Partial<SceneEntityRecord> {
    return {name, components: {Parent: {entity: 6}, UiText: {text: ` ${name} `}, UiButton: {}, NameMenuButton: fields}};
}

const MENU_PREFAB = new PrefabAsset("nameMenu.prefab.json", sceneOf(
    {name: "menu", components: {...COLUMN, UiSortOrder: {order: 1}}},
    {name: "heading", components: {...ROOT, UiText: {}, NameMenuText: {role: "Heading"}}},
    {name: "note", components: {...ROOT, UiText: {}, NameMenuText: {role: "Note"}}},
    {name: FIELD, components: {...ROOT, UiTextField: {}, UiSize: {widthMode: "fixed", width: 14}, NameMenuField: {}}},
    {name: "letters", components: {...ROOT, ...COLUMN, NameMenuLetters: {letterPrefab: {path: LETTER_FILE}, columnGap: 1}}},
    {name: "choices", components: {...ROOT, UiLayout: {direction: "row", justify: "spaceBetween"}}},
    choice("SAVE", {action: "Save"}), choice("CANCEL", {action: "Cancel", cue: "Back"}),
));

const CALLER_PREFAB = new PrefabAsset("caller.prefab.json", sceneOf(
    {name: "caller", components: COLUMN},
    {name: "PLAY", components: {...ROOT, UiText: {text: "PLAY"}, UiButton: {}, CoopMenuButton: {action: "Join"}}},
    {name: "NAME", components: {...ROOT, UiText: {text: "NAME"}, UiButton: {}, CoopMenuButton: {action: "Host"}}},
));

function letterAssetsOf({platform}: World): SceneAssetLoader {
    return {...platformSceneAssetLoader({files: platform.files, inflate: platform.inflate}), loadPrefab: () => LETTER_PREFAB};
}

class Caller extends WorldSource {
    public constructor(world: World) {
        super(world);
    }
}

class Player {
    private readonly cues: MenuCues;

    private constructor(private readonly rig: UiTestWorld, public readonly leaderboards: Leaderboards) {
        this.cues = this.world.resources.getOrCreate(MenuCues);
    }

    public static async named(name: string): Promise<Player> {
        const rig = createUiTestWorld([...GAMEPAD_SYSTEMS, ...LAST_INPUT_DEVICE_SYSTEMS, ...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...NAME_MENU_SYSTEMS], SCREEN_WIDTH, SCREEN_HEIGHT), {world} = rig;
        prefabSpawnerOf(world, engineRegistry(), letterAssetsOf(world));
        world.resources.insert(MENU_KEYS);
        const saveData = world.resources.insert(await SaveData.open(new MemorySaveDataStore())), settings = world.resources.insert(testLeaderboardSettings());
        const leaderboards = world.resources.insert(new Leaderboards({site: new ScriptedSite(), settings, saveData}));
        if (name !== NO_NAME) leaderboards.rename(name);
        await leaderboards.settled();
        world.resources.getOrCreate(Input).enqueue(padConnected());
        return new Player(rig, leaderboards).settle();
    }

    public open(): this {
        openNameMenu(this.world, MENU_PREFAB);
        return this.settle();
    }

    public openWithPad(): this {
        this.tapPad(GamepadButton.West);
        return this.open();
    }

    public openWithTouch(): this {
        this.touchCorner();
        return this.open();
    }

    public touchCorner(): void {
        this.step([touchDown(SCREEN_WIDTH - 1, SCREEN_HEIGHT - 1), touchUp(SCREEN_WIDTH - 1, SCREEN_HEIGHT - 1)]);
    }

    public async reloaded(): Promise<Player> {
        const player = await Player.named(this.leaderboards.playerName);
        reloadUiWorld(this.world, player.rig, letterAssetsOf(player.world));
        return player.settle();
    }

    public settle(): this {
        for (let frame = 0; frame < SETTLE_FRAMES; frame++) this.world.step(STEP_MS);
        this.cues.take();
        return this;
    }

    public step(events: readonly InputEvent[]): readonly MenuCue[] {
        stepWith(this.world, events, STEP_MS);
        const cues = this.cues.take();
        this.settle();
        return cues;
    }

    public press(key: Key): readonly MenuCue[] {
        return this.step(tapKey(key));
    }

    public type(text: string): void {
        for (const character of text) stepWith(this.world, [...typeText(character), keyUp(keyForCharacter(character)!.key)], STEP_MS);
        this.settle();
    }

    public tapPad(...buttons: readonly GamepadButton[]): readonly MenuCue[] {
        return buttons.flatMap(button => this.step([padDown(button), padUp(button)]));
    }

    public tap(name: string): readonly MenuCue[] {
        const rect = this.shownPart(name, UiRect)!, x = rect.x + rect.width * HALF, y = rect.y + rect.height * HALF;
        return [...this.step([touchDown(x, y)]), ...this.step([touchUp(x, y)])];
    }

    public get world(): World {
        return this.rig.world;
    }

    public get isOpen(): boolean {
        return isNameMenuOpen(this.world);
    }

    public get name(): string | undefined {
        return this.shownPart(FIELD, UiTextField)?.text;
    }

    public get focused(): string | undefined {
        return this.nameOf(this.world.resources.getOrCreate(UiFocus).focused);
    }

    public text(name: string): string | undefined {
        return this.shownPart(name, UiText)?.text;
    }

    public get keyCount(): number {
        return entitiesByName(this.world).get(LETTER)?.length ?? 0;
    }

    public get showsLetters(): boolean {
        return this.shownPart("A", UiText) !== undefined;
    }

    private nameOf(entity: Entity): string | undefined {
        const entityManager = this.world.entityManager, isKey = entityManager.nameOf(entity) === LETTER;
        return isKey ? entityManager.getComponent<UiText>(entity, UiText)?.text : entityManager.nameOf(entity);
    }

    private shownPart<T extends Component>(name: string, type: ComponentCtor<T>): T | undefined {
        const node = this.world.resources.get(UiTreeIndex).entities.find(entity => this.nameOf(entity) === name);
        return node === undefined ? undefined : this.world.entityManager.getComponent<T>(node, type);
    }
}

describe("NameMenuSystem with a keyboard", () => {
    test("typing goes into the field without the letters, and Enter saves the name", async () => {
        const player = (await Player.named(NO_NAME)).open();
        expect([player.focused, player.showsLetters, player.text("heading"), player.text("note")]).toEqual([FIELD, false, "YOUR NAME", "Shown to everyone who plays here"]);
        player.type("Old Tom");
        expect([player.press(Key.Enter), player.isOpen, player.leaderboards.playerName]).toEqual([[MenuCue.Confirm], false, "Old Tom"]);
    });

    test("the caret starts behind the saved name, and Escape keeps the old name even after typing", async () => {
        const player = (await Player.named("Mia")).open();
        player.type("x");
        expect(player.name).toBe("Miax");
        expect([player.press(Key.Escape), player.isOpen, player.leaderboards.playerName]).toEqual([[MenuCue.Back], false, "Mia"]);
        expect(player.open().name).toBe("Mia");
        expect([player.press(Key.Escape), player.isOpen]).toEqual([[MenuCue.Back], false]);
    });

    test("a name with nothing usable is denied and the dialog stays", async () => {
        const player = (await Player.named(NO_NAME)).open();
        expect([player.press(Key.Enter), player.isOpen]).toEqual([[MenuCue.Denied], true]);
        player.type("--");
        expect([player.press(Key.Enter), player.isOpen, player.leaderboards.playerName]).toEqual([[MenuCue.Denied], true, NO_NAME]);
    });

    test("letters that games bind to actions end in the field, also while a button has focus", async () => {
        const player = (await Player.named(NO_NAME)).open();
        player.type("wasdr");
        expect([player.focused, player.name]).toEqual([FIELD, "wasdr"]);
        player.press(Key.Tab);
        expect(player.focused).toBe("SAVE");
        player.type("wp");
        expect([player.focused, player.name, player.isOpen]).toEqual([FIELD, "wasdrwp", true]);
    });

    test("a held Enter that opened the dialog doesn't save", async () => {
        const player = await Player.named("Mia");
        player.step([keyDown(Key.Enter)]);
        player.open();
        expect([player.step([keyDown(Key.Enter, REPEATED)]), player.isOpen]).toEqual([[], true]);
    });

    test("refused characters and more than twelve never stay, and the caret keeps its place", async () => {
        const player = (await Player.named("Mia")).open();
        player.press(Key.Left);
        player.type("@n");
        expect(player.name).toBe("Mina");
        player.step([{type: "paste", text: "<<  Old   Tommy of the hill>>"}]);
        expect(player.name).toBe("Min Old Toma");
        player.type("x");
        expect(player.name).toBe("Min Old Toma");
    });
});

describe("NameMenuSystem with a gamepad", () => {
    test("starts on the first letter, or on Save when there is a name", async () => {
        expect((await Player.named(NO_NAME)).openWithPad().focused).toBe("A");
        expect((await Player.named("Mia")).openWithPad().focused).toBe("SAVE");
    });

    test("walks by rows and columns, around the sides, down to the buttons and back up", async () => {
        const player = (await Player.named(NO_NAME)).openWithPad(), {DPadUp, DPadDown, DPadLeft, DPadRight} = GamepadButton;
        const walked = [DPadUp, DPadLeft, DPadDown, DPadDown, DPadLeft, DPadDown, DPadDown, DPadUp, DPadRight, DPadRight, DPadDown, DPadRight, DPadRight, DPadDown, DPadUp, DPadUp]
            .map(button => [player.tapPad(button).length, player.focused]);
        expect(walked).toEqual([
            [0, "A"], [1, "J"], [1, "T"], [1, "Delete"], [1, "Space"], [1, "8"], [1, "CANCEL"], [1, "9"], [1, "0"], [1, "1"], [1, "SAVE"], [1, "CANCEL"], [1, "SAVE"], [0, "SAVE"], [1, "0"], [1, "U"],
        ]);
    });

    test("a held stick repeats", async () => {
        const player = (await Player.named(NO_NAME)).openWithPad();
        player.step([padAxis(GamepadAxis.LeftX, STICK_RIGHT)]);
        expect(player.focused).toBe("B");
        player.world.step(PAST_STICK_REPEAT_MS);
        player.world.step(PAST_STICK_REPEAT_MS);
        expect(player.focused).toBe("D");
    });

    test("picks a name in capitals and small letters and saves it", async () => {
        const player = (await Player.named(NO_NAME)).openWithPad(), {South, DPadUp, DPadDown, DPadLeft, DPadRight} = GamepadButton;
        expect(player.tapPad(South, DPadRight, South)).toEqual([MenuCue.Confirm, MenuCue.Move, MenuCue.Confirm]);
        player.tapPad(DPadDown, DPadDown, DPadLeft, DPadLeft, DPadLeft, South, South, DPadUp, South);
        expect([player.focused, player.name]).toEqual(["S", "Ab S"]);
        player.tapPad(South, DPadDown, DPadDown, DPadDown, DPadLeft);
        expect([player.focused, player.tapPad(South), player.isOpen, player.leaderboards.playerName]).toEqual(["SAVE", [MenuCue.Confirm], false, "Ab Ss"]);
    });

    test("deleting from nothing, a letter too many and saving nothing are denied, and back cancels", async () => {
        const player = (await Player.named(NO_NAME)).openWithPad(), {South, East, DPadUp, DPadDown, DPadLeft} = GamepadButton;
        player.tapPad(DPadLeft, DPadDown, DPadDown);
        expect([player.focused, player.tapPad(South)]).toEqual(["Delete", [MenuCue.Denied]]);
        player.tapPad(DPadDown, DPadDown, DPadLeft);
        expect([player.focused, player.tapPad(South), player.isOpen]).toEqual(["SAVE", [MenuCue.Denied], true]);
        player.tapPad(DPadUp);
        const picks = [...LONGEST_NAME].map(() => player.tapPad(South));
        expect([picks.flat(), player.tapPad(South), player.name]).toEqual([[...LONGEST_NAME].map(() => MenuCue.Confirm), [MenuCue.Denied], "0".repeat(LONGEST_NAME.length)]);
        expect([player.tapPad(East), player.isOpen, player.leaderboards.playerName]).toEqual([[MenuCue.Back], false, NO_NAME]);
    });
});

describe("NameMenuSystem with touch", () => {
    test("taps pick letters and save without the field taking focus, which a tap on it may", async () => {
        const player = (await Player.named(NO_NAME)).openWithTouch();
        expect([player.showsLetters, player.focused]).toEqual([true, "A"]);
        for (const letter of ["M", "I", "Q", "Delete", "A"]) player.tap(letter);
        expect([player.name, player.focused]).toEqual(["Mia", "A"]);
        player.tap(FIELD);
        expect([player.focused, player.showsLetters]).toEqual([FIELD, true]);
        player.tap("Space");
        player.tap("B");
        expect([player.tap("SAVE"), player.isOpen, player.leaderboards.playerName]).toEqual([[MenuCue.Confirm], false, "Mia B"]);
    });

    test("tapping Cancel keeps the old name", async () => {
        const player = (await Player.named("Mia")).openWithTouch();
        player.tap("B");
        expect([player.name, player.tap("CANCEL"), player.isOpen, player.leaderboards.playerName]).toEqual(["Miab", [MenuCue.Back], false, "Mia"]);
    });
});

describe("NameMenuSystem", () => {
    test("the letters come and go with the device, and the first key typed after a gamepad counts", async () => {
        const player = (await Player.named(NO_NAME)).open(), seen: unknown[] = [];
        const see = (): number => seen.push([player.showsLetters, player.focused, player.name]);
        player.tapPad(GamepadButton.DPadDown);
        see();
        player.tapPad(GamepadButton.South);
        player.type("w");
        see();
        player.tapPad(GamepadButton.DPadDown);
        see();
        player.step([pointerMove(1, 1)]);
        player.step([pointerMove(SCREEN_WIDTH - 1, 1)]);
        see();
        player.tap("SAVE");
        see();
        expect(seen).toEqual([[true, "A", NO_NAME], [false, FIELD, "Aw"], [true, "SAVE", "Aw"], [false, FIELD, "Aw"], [undefined, undefined, undefined]].map(([letters, ...rest]) => [letters === true, ...rest]));
        expect(player.leaderboards.playerName).toBe("Aw");
    });

    test("opens over another menu, once, and gives the focus back", async () => {
        const player = await Player.named("Mia"), {world} = player, caller = new GameMenu(new Caller(world), CoopMenuButton);
        caller.open(CALLER_PREFAB);
        player.settle();
        caller.focus("host");
        player.settle().open();
        expect([player.text("NAME"), player.focused]).toEqual([undefined, FIELD]);
        player.type("x");
        player.open();
        expect([player.name, [...world.resources.get(UiTreeIndex).roots].length]).toEqual(["Miax", 1]);
        player.press(Key.Escape);
        expect([player.text("NAME"), player.focused, player.isOpen]).toEqual(["NAME", "NAME", false]);
    });

    test("is open from the request on", async () => {
        const player = await Player.named(NO_NAME);
        openNameMenu(player.world, MENU_PREFAB);
        const seen = [player.isOpen];
        for (let frame = 0; frame < SETTLE_FRAMES; frame++) {
            player.world.step(STEP_MS);
            seen.push(player.isOpen);
        }
        expect(seen.every(isOpen => isOpen)).toBe(true);
    });

    test("a watch sees it open, then just closed for one look", async () => {
        const player = await Player.named(NO_NAME), watch = new NameMenuWatch(), phases = [watch.phaseIn(player.world)];
        openNameMenu(player.world, MENU_PREFAB);
        phases.push(watch.phaseIn(player.world));
        for (let frame = 0; frame < SETTLE_FRAMES; frame++) player.world.step(STEP_MS);
        player.press(Key.Escape);
        phases.push(watch.phaseIn(player.world), watch.phaseIn(player.world));
        expect(phases).toEqual([NameMenuPhase.Closed, NameMenuPhase.Open, NameMenuPhase.JustClosed, NameMenuPhase.Closed]);
    });

    test("a prefab that names no letter prefab says so", async () => {
        const player = await Player.named(NO_NAME);
        const plain = new PrefabAsset("plain.prefab.json", sceneOf({name: "menu", components: {UiTextField: {}, NameMenuField: {}, NameMenuLetters: {}}}));
        openNameMenu(player.world, plain);
        expect(() => player.settle()).toThrow("NameMenuLetters.letterPrefab");
        expect(new NameMenuButton().cue).toBe(MenuCue.None);
    });
});

test("after a reload the open dialog keeps the typed letters, has each key once, and still types and saves", async () => {
    const opened = (await Player.named(NO_NAME)).openWithTouch();
    opened.tap("B");
    const player = await opened.reloaded();
    player.touchCorner();
    player.tap("O");
    expect([player.isOpen, player.keyCount, player.name]).toEqual([true, opened.keyCount, "Bo"]);
    player.tap("SAVE");
    expect([player.isOpen, player.leaderboards.playerName]).toEqual([false, "Bo"]);
});

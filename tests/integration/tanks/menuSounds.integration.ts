import {App, EntityQuery} from "../../../src/engine/core";
import type {DebugWorld, Entity} from "../../../src/engine/core";
import {GamepadButton, Key} from "../../../src/engine/input";
import {LocalGameServer, NetworkClient, WebSocketClientTransport} from "../../../src/engine/network";
import {TextColor} from "../../../src/engine/rendering";
import {UiBox, uiBoxBackground, UiFocus, UiState} from "../../../src/engine/ui";
import {consoleOverride} from "../../../src/engine/debugging";
import {originalConsole} from "../../../src/engine/debugging/originalConsole";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {startCellsDemo, TANKS_PROJECT} from "../../support/demoProjects";
import {TerminalScreen} from "../../support/terminalScreen";
import {projectPlatform, TanksDriver} from "../../support/tanks/tanksDriver";
import {TankSoundLog} from "../../support/tanks/tankSoundLog";
import {insertSaveData} from "../../support/tanks/tanksSaves";
import {BACK_SOUND, CONFIRM_SOUND, DENIED_SOUND, MenuSoundTracker, MOVE_SOUND} from "../../support/tanks/menuSoundTracker";
import {centerOf, coopButtonOf, menuButtonOf, movePointer, pressPointer, releasePointer} from "../../support/tanks/menuPointer";
import {TanksPhase} from "../../../demo/tanks/generated/config";
import {TanksMenuAction} from "../../../demo/tanks/scripts/ui/menu/menuComponents";
import {TanksSettingValue} from "../../../demo/tanks/scripts/ui/settings/settingsComponents";
import {settingOf} from "../../../demo/tanks/scripts/ui/settings/settingWidgets";
import {TanksCoopAction, TanksCoopAddress} from "../../../demo/tanks/scripts/ui/coop/coopComponents";
import {coopSessionOf} from "../../../demo/tanks/scripts/ui/coop/coopSession";

const FRAMES_PER_SECOND = 60;
const TERMINAL_SIZE = {columns: 80, rows: 24};
const SETTLE_FRAMES = 5;
const TITLE_FRAMES = 30;
const ATTRACT_FRAMES = 10 * FRAMES_PER_SECOND;
const MAX_SCENE_FRAMES = 2 * FRAMES_PER_SECOND;
const PHASE_CHANGE_FRAMES = 30;
const MAX_MENU_PRESSES = 12;
const MAX_DIFFICULTY_STEPS = 6;
const SILENCE = "";
const BATTLE_SOUNDS: readonly string[] = ["fire.wav", "shellBounce.wav", "crateHit.wav", "tankExplosion.wav"];
const NO_PLAYS = 0;
const FIRST_STAGE = 0;
const BAD_ADDRESS = "not an address";
const ONE_COLUMN = 1;
const RESTING_FRAMES = 30;
const SCREEN_CORNER = {x: 0, y: 0};
const RUMBLE_FIELD = "feel.rumble";
const TITLE_ACTIONS: readonly TanksMenuAction[] = [
    TanksMenuAction.Play, TanksMenuAction.Mode, TanksMenuAction.Difficulty, TanksMenuAction.Stage, TanksMenuAction.Records, TanksMenuAction.Coop, TanksMenuAction.Settings, TanksMenuAction.QuitGame,
];
const CONFIRM_ARROWS: readonly (readonly [Key, TanksMenuAction])[] = [
    [Key.Down, TanksMenuAction.ConfirmReset], [Key.Up, TanksMenuAction.CancelReset], [Key.Right, TanksMenuAction.ConfirmReset], [Key.Left, TanksMenuAction.CancelReset],
];
const NOTICE = {heading: "HEADING", message: "message"};

function log(message: string): void {
    process.stdout.write(message + "\n");
}

let failures = 0;
function expect(condition: boolean, label: string): void {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

const errors: string[] = [];
const recorder: Console = Object.create(originalConsole);
recorder.error = (...data: unknown[]) => errors.push(data.map(String).join(" "));
recorder.warn = () => undefined;
consoleOverride.addConsoleEventListener(recorder);

const Networking = {
    Client: "client",
    None: "none",
} as const;

type Networking = typeof Networking[keyof typeof Networking];

class SoundGame {
    public readonly log = new TankSoundLog();
    private readonly menuSounds = new MenuSoundTracker(this.log);

    public constructor(public readonly driver: TanksDriver) {
        this.log.install(driver.world);
    }

    public get world(): DebugWorld {
        return this.driver.world;
    }

    public async expectSounds(expected: string, label: string, act: () => void): Promise<void> {
        this.menuSounds.takeHeard();
        act();
        await this.driver.step(SETTLE_FRAMES);
        const heard = this.menuSounds.takeHeard();
        expect(heard === expected, `${label}: "${expected}"${heard === expected ? "" : `, heard "${heard}"`}`);
    }

    public async tapping(key: Key, expected: string, label: string): Promise<void> {
        await this.expectSounds(expected, label, () => this.driver.tap(key));
    }

    public async pressing(button: Entity, expected: string, label: string): Promise<void> {
        const point = centerOf(this.world, button);
        this.menuSounds.takeHeard();
        pressPointer(this.world, point);
        await this.driver.step();
        releasePointer(this.world, point);
        await this.driver.step(SETTLE_FRAMES);
        const heard = this.menuSounds.takeHeard();
        expect(heard === expected, `${label}: "${expected}"${heard === expected ? "" : `, heard "${heard}"`}`);
    }

    public async focus(action: TanksMenuAction): Promise<void> {
        for (let press = 0; press < MAX_MENU_PRESSES && this.driver.focusedAction() !== action; press++) {
            this.driver.tap(Key.Down);
            await this.driver.step();
        }
        await this.driver.step(SETTLE_FRAMES);
        if (this.driver.focusedAction() !== action) expect(false, `the keys reach "${action}"`);
    }
}

function backgroundOf(world: DebugWorld, entity: Entity): TextColor {
    const entities = world.entityManager;
    return uiBoxBackground(entities.getComponent<UiBox>(entity, UiBox)!, entities.getComponent<UiState>(entity, UiState)!.bits);
}

function settingValueOf(world: DebugWorld, field: string): Entity {
    let found: Entity | undefined;
    const query = new EntityQuery(world, [TanksSettingValue]);
    query.stream({read: {value: TanksSettingValue}}, {includeEntity: true}).forEach(({entity}) => {
        if (settingOf(world.entityManager, entity)?.field === field) found = entity;
    });
    query.dispose();
    if (found === undefined) throw new Error(`no setting value shows "${field}"`);
    return found;
}

function showsOneHighlight(game: SoundGame, action: TanksMenuAction): boolean {
    const world = game.world, focused = backgroundOf(world, menuButtonOf(world, action));
    const others = TITLE_ACTIONS.filter(other => other !== action).map(other => backgroundOf(world, menuButtonOf(world, other)));
    return game.driver.focusedAction() === action && !TextColor.isDefault(focused) && others.every(other => TextColor.isDefault(other));
}

function addressFocused(world: DebugWorld): boolean {
    const focused = world.resources.getOrCreate(UiFocus).focused;
    return world.entityManager.exists(focused) && world.entityManager.hasComponent(focused, TanksCoopAddress);
}

async function startGame(networking: Networking = Networking.None): Promise<SoundGame> {
    const terminal = new MemoryTerminal(TERMINAL_SIZE), platform = projectPlatform(), world = new App({platform}).createDebugWorld();
    if (networking === Networking.Client) world.resources.insert(new NetworkClient(new WebSocketClientTransport(WebSocket), platform.now));
    await insertSaveData(world);
    await startCellsDemo(world, new AnsiCellPresenter(terminal), TANKS_PROJECT);
    const game = new SoundGame(new TanksDriver(world, terminal, new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows)));
    await game.expectSounds(SILENCE, "opening the title and focusing PLAY is silent", () => undefined);
    await game.driver.step(TITLE_FRAMES);
    return game;
}

async function checkTitle(): Promise<void> {
    log("--- the title over the attract battle");
    const game = await startGame(), driver = game.driver;
    await driver.step(ATTRACT_FRAMES);
    await game.tapping(Key.Down, MOVE_SOUND, "Down moves the focus");
    await game.tapping(Key.Up, MOVE_SOUND, "Up moves it back");
    await game.tapping(Key.Tab, MOVE_SOUND, "Tab moves the focus");
    await game.focus(TanksMenuAction.Mode);
    await game.tapping(Key.Right, MOVE_SOUND, "Right on MODE ticks");
    await game.tapping(Key.Enter, MOVE_SOUND, "Enter on MODE ticks once");
    await game.tapping(Key.Z, SILENCE, "an unbound key is silent");
    await game.pressing(menuButtonOf(game.world, TanksMenuAction.Coop), DENIED_SOUND, "pressing the disabled CO-OP button is denied");
    await game.tapping(Key.Escape, BACK_SOUND, "Esc moves to QUIT");
    expect(BATTLE_SOUNDS.every(file => game.log.playsOf(file).length === NO_PLAYS), `the attract battle stays silent for ${ATTRACT_FRAMES} frames while the menu sounds play`);
    game.world.stop();
}

async function checkLockedDifficulty(): Promise<void> {
    log("--- a locked difficulty");
    const game = await startGame(), driver = game.driver;
    await game.focus(TanksMenuAction.Difficulty);
    for (let step = 0; step < MAX_DIFFICULTY_STEPS && !driver.screenText().includes("LOCKED"); step++) await game.tapping(Key.Right, MOVE_SOUND, "Right on DIFFICULTY ticks");
    await game.focus(TanksMenuAction.Play);
    await game.tapping(Key.Enter, DENIED_SOUND, "PLAY on a locked difficulty is denied");
    expect(driver.state.phase === TanksPhase.Title, "and the run does not start");
    game.world.stop();
}

async function checkRecordsAndReset(): Promise<void> {
    log("--- records and the reset confirm");
    const game = await startGame();
    await game.focus(TanksMenuAction.Records);
    await game.tapping(Key.Enter, CONFIRM_SOUND, "RECORDS confirms, and opening the panel adds nothing");
    await game.tapping(Key.Right, MOVE_SOUND, "Right changes the difficulty shown");
    await game.focus(TanksMenuAction.RecordsTable);
    await game.tapping(Key.Enter, MOVE_SOUND, "switching the table ticks");
    await game.focus(TanksMenuAction.ResetProgress);
    await game.tapping(Key.Enter, CONFIRM_SOUND, "RESET opens the confirm");
    await game.tapping(Key.Escape, BACK_SOUND, "Esc cancels the confirm");
    await game.tapping(Key.Enter, CONFIRM_SOUND, "RESET opens it again");
    await game.focus(TanksMenuAction.CancelReset);
    await game.tapping(Key.Enter, BACK_SOUND, "CANCEL goes back");
    await game.tapping(Key.Enter, CONFIRM_SOUND, "RESET opens it a third time");
    for (const [key, action] of CONFIRM_ARROWS) {
        await game.tapping(key, MOVE_SOUND, `arrow ${key} moves the focus in the confirm`);
        expect(game.driver.focusedAction() === action, `and "${action}" has it`);
    }
    await game.tapping(Key.Tab, MOVE_SOUND, "Tab moves to RESET");
    await game.tapping(Key.Enter, CONFIRM_SOUND, "RESET in the confirm confirms");
    await game.tapping(Key.Escape, BACK_SOUND, "Esc closes the records");
    game.world.stop();
}

async function checkSettings(game: SoundGame, place: string): Promise<void> {
    await game.focus(TanksMenuAction.Settings);
    await game.tapping(Key.Enter, CONFIRM_SOUND, `SETTINGS confirms ${place}`);
    await game.tapping(Key.Left, MOVE_SOUND, "Left lowers the master volume with one tick");
    await game.tapping(Key.Right, MOVE_SOUND, "Right raises it with one tick");
    await game.tapping(Key.Right, SILENCE, "Right at the highest volume changes nothing and is silent");
    await game.tapping(Key.Enter, SILENCE, "Enter on a volume changes nothing and is silent");
    await game.tapping(Key.Up, MOVE_SOUND, "Up wraps to BACK");
    await game.tapping(Key.Enter, BACK_SOUND, "BACK goes back");
    await game.tapping(Key.Enter, CONFIRM_SOUND, "SETTINGS opens again");
    await game.tapping(Key.Escape, BACK_SOUND, "Esc goes back");
}

async function checkRun(): Promise<void> {
    log("--- pause, settings and results");
    const game = await startGame(), driver = game.driver;
    await checkSettings(game, "on the title");
    await game.focus(TanksMenuAction.Play);
    await game.tapping(Key.Enter, CONFIRM_SOUND, "PLAY confirms");
    await driver.runUntil(() => driver.state.phase === TanksPhase.Playing && driver.ownTank() !== undefined, MAX_SCENE_FRAMES);
    await driver.step(SETTLE_FRAMES);
    await game.tapping(Key.Escape, SILENCE, "Esc opens the pause menu in silence");
    expect(driver.state.paused, "the game is paused");
    await game.tapping(Key.Down, MOVE_SOUND, "Down moves the focus while paused");
    await checkSettings(game, "while paused");
    await game.tapping(Key.Escape, BACK_SOUND, "Esc resumes");
    driver.connectPad();
    await game.expectSounds(SILENCE, "Start opens the pause menu in silence", () => driver.tapPad(GamepadButton.Start));
    await game.expectSounds(MOVE_SOUND, "the d-pad moves the focus", () => driver.tapPad(GamepadButton.DPadDown));
    await game.expectSounds(BACK_SOUND, "East resumes", () => driver.tapPad(GamepadButton.East));
    driver.setBotKills(driver.config.stages[FIRST_STAGE].botKillsToWin);
    await driver.runUntil(() => driver.menuShows(TanksMenuAction.Retry), PHASE_CHANGE_FRAMES);
    await game.expectSounds(SILENCE, "the results open in silence", () => undefined);
    await game.tapping(Key.Down, MOVE_SOUND, "Down moves to TITLE");
    await game.tapping(Key.Up, MOVE_SOUND, "Up moves to RETRY");
    await game.tapping(Key.Escape, BACK_SOUND, "Esc moves to TITLE");
    await game.tapping(Key.Escape, BACK_SOUND, "a second Esc leaves for the title");
    game.world.stop();
}

async function checkHover(): Promise<void> {
    log("--- a mouse over the menus");
    const game = await startGame(), driver = game.driver, world = game.world;
    const settings = centerOf(world, menuButtonOf(world, TanksMenuAction.Settings)), records = centerOf(world, menuButtonOf(world, TanksMenuAction.Records));
    await game.expectSounds(MOVE_SOUND, "moving the mouse onto SETTINGS moves the focus", () => movePointer(world, settings));
    expect(showsOneHighlight(game, TanksMenuAction.Settings), "SETTINGS is focused and is the only highlighted button");
    await game.expectSounds(SILENCE, "moving within SETTINGS is silent", () => movePointer(world, {x: settings.x + ONE_COLUMN, y: settings.y}));
    await game.tapping(Key.Up, MOVE_SOUND, "Up moves on from under the resting mouse");
    await driver.step(RESTING_FRAMES);
    const keyed = driver.focusedAction();
    expect(keyed !== undefined && keyed !== TanksMenuAction.Settings && showsOneHighlight(game, keyed), `after ${RESTING_FRAMES} frames the keyed button "${keyed}" still has the only highlight`);
    await game.tapping(Key.Up, MOVE_SOUND, "Up moves again");
    await game.expectSounds(MOVE_SOUND, "moving the mouse again takes the focus back", () => movePointer(world, settings));
    expect(showsOneHighlight(game, TanksMenuAction.Settings), "SETTINGS has the only highlight again");
    await game.expectSounds(SILENCE, "moving onto the disabled CO-OP button changes nothing", () => movePointer(world, centerOf(world, menuButtonOf(world, TanksMenuAction.Coop))));
    expect(showsOneHighlight(game, TanksMenuAction.Settings), "SETTINGS keeps the focus");
    await game.expectSounds(MOVE_SOUND, "RECORDS takes the focus from the mouse", () => movePointer(world, records));
    await game.pressing(menuButtonOf(world, TanksMenuAction.Records), CONFIRM_SOUND, "clicking the hovered RECORDS only confirms");
    await game.tapping(Key.Escape, BACK_SOUND, "Esc closes the records under the resting mouse");
    await game.pressing(menuButtonOf(world, TanksMenuAction.Mode), MOVE_SOUND, "clicking MODE without hovering first ticks once");
    await game.expectSounds(SILENCE, "moving off the buttons is silent", () => movePointer(world, SCREEN_CORNER));
    expect(showsOneHighlight(game, TanksMenuAction.Mode), "a clicked button keeps the highlight when the mouse leaves");
    await game.focus(TanksMenuAction.Settings);
    movePointer(world, settings);
    await driver.step(SETTLE_FRAMES);
    await game.tapping(Key.Enter, CONFIRM_SOUND, "SETTINGS opens under the resting mouse without a move sound");
    const rumble = settingValueOf(world, RUMBLE_FIELD);
    await game.expectSounds(MOVE_SOUND, "moving onto a setting's value focuses its row", () => movePointer(world, centerOf(world, rumble)));
    expect(settingOf(world.entityManager, world.resources.getOrCreate(UiFocus).focused)?.field === RUMBLE_FIELD, "the pad rumble row is focused");
    await game.pressing(rumble, MOVE_SOUND, "clicking the value ticks once");
    game.world.stop();
}

async function checkCoopMenu(): Promise<void> {
    log("--- the co-op menu");
    const game = await startGame(Networking.Client), driver = game.driver;
    expect(game.world.resources.tryGet(LocalGameServer) === undefined, "this game cannot host");
    await game.focus(TanksMenuAction.Coop);
    await game.tapping(Key.Enter, CONFIRM_SOUND, "CO-OP confirms, and focusing the address adds nothing");
    await game.expectSounds(SILENCE, "typing an address is silent", () => driver.input.enqueue({type: "text", text: BAD_ADDRESS}));
    await game.tapping(Key.Enter, DENIED_SOUND, "joining a bad address is denied");
    await game.pressing(coopButtonOf(game.world, TanksCoopAction.HostCoop), DENIED_SOUND, "pressing the disabled HOST CO-OP is denied");
    await game.expectSounds(SILENCE, "moving the mouse onto JOIN while the address is focused is silent", () => movePointer(game.world, centerOf(game.world, coopButtonOf(game.world, TanksCoopAction.Join))));
    expect(addressFocused(game.world), "and the address keeps the focus");
    movePointer(game.world, SCREEN_CORNER);
    await driver.step(SETTLE_FRAMES);
    game.world.resources.getOrCreate(UiFocus).focus(coopButtonOf(game.world, TanksCoopAction.Back));
    await game.expectSounds(MOVE_SOUND, "with a button focused, moving the mouse onto JOIN focuses it", () => movePointer(game.world, centerOf(game.world, coopButtonOf(game.world, TanksCoopAction.Join))));
    expect(game.world.resources.getOrCreate(UiFocus).focused === coopButtonOf(game.world, TanksCoopAction.Join), "JOIN is focused");
    driver.connectPad();
    await game.expectSounds(DENIED_SOUND, "North, host co-op, is denied", () => driver.tapPad(GamepadButton.North));
    await game.expectSounds(MOVE_SOUND, "the d-pad edits the address with a tick", () => driver.tapPad(GamepadButton.DPadUp));
    await game.tapping(Key.Tab, MOVE_SOUND, "Tab moves the focus");
    await game.pressing(coopButtonOf(game.world, TanksCoopAction.Back), BACK_SOUND, "BACK goes back");
    await game.tapping(Key.Enter, CONFIRM_SOUND, "CO-OP opens again");
    await game.tapping(Key.Escape, BACK_SOUND, "Esc goes back");
    const session = coopSessionOf(game.world);
    await game.expectSounds(SILENCE, "a notice opens in silence", () => {
        session.notice = NOTICE;
    });
    await game.tapping(Key.Enter, CONFIRM_SOUND, "OK confirms");
    game.world.stop();
}

async function main(): Promise<void> {
    await checkTitle();
    await checkLockedDifficulty();
    await checkRecordsAndReset();
    await checkRun();
    await checkHover();
    await checkCoopMenu();
    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);
    consoleOverride.removeConsoleEventListener(recorder);
    if (failures > 0) {
        console.error(`${failures} tanks menu sounds integration failures`);
        process.exit(1);
    }
    log("tanks menu sounds integration test OK");
    process.exit(0);
}

void main();

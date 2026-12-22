import {App, EntityQuery} from "../../../src/engine/core";
import type {DebugWorld, Entity} from "../../../src/engine/core";
import {GamepadAxis, GamepadButton, Key} from "../../../src/engine/input";
import {MemorySaveDataStore, SaveData} from "../../../src/engine/saveData";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {UiDropdownState, UiFocus, UiRect, UiScroll, UiTextField} from "../../../src/engine/ui";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {SwarmConfig} from "../../../demo/swarm/generated/config";
import {SETTINGS_DOCUMENT} from "../../../demo/swarm/scripts/progress/saveDocuments";
import {settingOf} from "../../../demo/swarm/scripts/ui/settings/settingRows";
import {SwarmSettingAction, SwarmSettingButton} from "../../../demo/swarm/scripts/ui/settings/settingsComponents";
import {startCellsDemo, SWARM_PROJECT} from "../../support/demoProjects";
import {TerminalScreen} from "../../support/terminalScreen";
import {projectPlatform, SwarmDriver} from "../../support/swarm/driver";
import {SwarmHostCommandLog} from "../../support/swarm/hostCommandLog";
import {settingsMenuOpen} from "../../support/swarm/pauseChecks";
import {expect, finishSwarmTest, log} from "../../support/swarm/report";
import {SETTLE_FRAMES, STICK_AT_REST} from "../../support/swarm/testConstants";

const SMALL_TERMINAL = {columns: 80, rows: 24};
const VOLUME_FIELD = "masterVolume";
const SCALE_FIELD = "uiScale";
const FONT_FIELD = "glyphSource";
const FPS_FIELD = "showFps";
const PILOT_FIELD = "pilotName";
const SEED_FIELD = "randomSeed";
const LIVES_FIELD = "ship.startLives";
const BOMBS_FIELD = "bomb.startBombs";
const ROW_ORDER: readonly string[] = [
    VOLUME_FIELD, "music.volume", "sounds.volume", "fullscreen", SCALE_FIELD, FONT_FIELD, FPS_FIELD, PILOT_FIELD,
    SEED_FIELD, LIVES_FIELD, "ship.speedUnitsPerSecond", "ship.invulnerabilityMs", "weapon.fireRateShotsPerSecond", "weapon.bulletSpeedUnitsPerSecond",
    BOMBS_FIELD, "bomb.maxBombs", "bomb.radiusUnits", "waves.firstWave", "waves.intermissionMs", "waves.enemySpeedJitterFraction",
];
const BUTTON_ORDER: readonly string[] = [SwarmSettingAction.Controls, SwarmSettingAction.Reset, SwarmSettingAction.ResetProgress, SwarmSettingAction.Close];
const MENU_ORDER: readonly string[] = [...ROW_ORDER, ...BUTTON_ORDER];
const RESET_ANSWERS: readonly string[] = [SwarmSettingAction.ConfirmReset, SwarmSettingAction.CancelReset];
const NOWHERE = "nowhere";
const FULL_TILT = 1;
const STICK_REPEAT_FRAMES = 60;
const TYPED_BOMBS = 7;
const BOMBS_AFTER_STEP = TYPED_BOMBS + 1;
const NO_SAVED_SETTINGS = 0;
const LETTER = "s";

interface PadRun {
    readonly world: DebugWorld;
    readonly driver: SwarmDriver;
    readonly config: SwarmConfig;
}

async function openSettings(): Promise<PadRun> {
    const terminal = new MemoryTerminal(SMALL_TERMINAL), screen = new TerminalScreen(SMALL_TERMINAL.columns, SMALL_TERMINAL.rows);
    const world = new App({platform: projectPlatform()}).createDebugWorld();
    world.resources.insert(await SaveData.open(new MemorySaveDataStore(new Map())));
    await startCellsDemo(world, new AnsiCellPresenter(terminal), SWARM_PROJECT);
    const hostCommands = new SwarmHostCommandLog();
    hostCommands.install(world);
    const driver = new SwarmDriver(world, () => {
        hostCommands.drain();
        screen.write(terminal.text());
        terminal.clear();
    });
    driver.connectPad();
    driver.step(SETTLE_FRAMES);
    const run = {world, driver, config: world.resources.get(SwarmConfig)};
    tapPad(run, GamepadButton.North);
    return run;
}

function tapPad(run: PadRun, button: GamepadButton): void {
    run.driver.tapPad(button);
    run.driver.step(SETTLE_FRAMES);
}

function tapKey(run: PadRun, key: Key): void {
    run.driver.tap(key);
    run.driver.step(SETTLE_FRAMES);
}

function typeText(run: PadRun, text: string): void {
    run.driver.input.enqueue({type: "text", text});
    run.driver.step(SETTLE_FRAMES);
}

function focusedEntity(run: PadRun): Entity {
    return run.world.resources.get(UiFocus).focused;
}

function focusedName(run: PadRun): string {
    const entityManager = run.world.entityManager, focused = focusedEntity(run);
    if (!entityManager.exists(focused)) return NOWHERE;
    return entityManager.getComponent<SwarmSettingButton>(focused, SwarmSettingButton)?.action ?? settingOf(entityManager, focused)?.field ?? NOWHERE;
}

function focusedText(run: PadRun): string | undefined {
    return run.world.entityManager.getComponent<UiTextField>(focusedEntity(run), UiTextField)?.text;
}

function moveTo(run: PadRun, name: string): void {
    for (let press = 0; press < MENU_ORDER.length && focusedName(run) !== name; press++) tapPad(run, GamepadButton.DPadDown);
    if (focusedName(run) !== name) throw new Error(`the d-pad never reached ${name}`);
}

function focusedIsInView(run: PadRun): boolean {
    const query = new EntityQuery(run.world, [UiScroll, UiRect]), rect = run.world.entityManager.getComponent<UiRect>(focusedEntity(run), UiRect);
    const view = query.tryGetSingleton({rect: UiRect})?.rect;
    query.dispose();
    return rect !== undefined && view !== undefined && rect.y >= view.y && rect.y + rect.height <= view.y + view.height;
}

function fontListOpen(run: PadRun): boolean {
    const query = new EntityQuery(run.world, [UiDropdownState]), popup = query.tryGetSingleton({state: UiDropdownState})?.state.popup;
    query.dispose();
    return popup !== undefined && run.world.entityManager.exists(popup);
}

function savedSettingCount(run: PadRun): number {
    return run.world.resources.get(SaveData).load(SETTINGS_DOCUMENT).size;
}

async function checkOrder(): Promise<void> {
    log("--- the pad walks every settings row and button");
    const run = await openSettings(), visited: string[] = [], hidden: string[] = [];
    for (const _ of MENU_ORDER) {
        const name = focusedName(run);
        visited.push(name);
        if (ROW_ORDER.includes(name) && !focusedIsInView(run)) hidden.push(name);
        tapPad(run, GamepadButton.DPadDown);
    }
    expect(visited.join() === MENU_ORDER.join(), `d-pad down visits the rows and then the buttons in order (${visited.join(", ")})`);
    expect(hidden.length === 0, `every focused row is scrolled into view (${hidden.join(", ") || "none hidden"})`);
    expect(focusedName(run) === VOLUME_FIELD && focusedIsInView(run), "down from CLOSE wraps to the first row");
    expect(savedSettingCount(run) === NO_SAVED_SETTINGS, "walking through the rows changes no setting");
    const backwards = MENU_ORDER.map(() => {
        tapPad(run, GamepadButton.DPadUp);
        return focusedName(run);
    });
    expect(backwards.join() === [...MENU_ORDER].reverse().join(), "d-pad up visits them in reverse, out of the text fields too");
    run.driver.tiltStick(GamepadAxis.LeftY, FULL_TILT);
    run.driver.step(SETTLE_FRAMES);
    const afterTilt = focusedName(run);
    run.driver.step(STICK_REPEAT_FRAMES);
    const afterHold = MENU_ORDER.indexOf(focusedName(run));
    run.driver.tiltStick(GamepadAxis.LeftY, STICK_AT_REST);
    run.driver.step(SETTLE_FRAMES);
    expect(afterTilt === MENU_ORDER[1] && afterHold > 1, `the left stick moves one row and repeats while held (${afterTilt}, then ${MENU_ORDER[afterHold]})`);
    moveTo(run, SwarmSettingAction.Controls);
    tapPad(run, GamepadButton.DPadRight);
    const right = focusedName(run);
    tapPad(run, GamepadButton.DPadLeft);
    tapPad(run, GamepadButton.DPadLeft);
    expect(right === SwarmSettingAction.Reset && focusedName(run) === SwarmSettingAction.Close, "left and right move among the bottom buttons");
    run.world.stop();
}

async function checkValues(): Promise<void> {
    log("--- the pad changes the settings");
    const run = await openSettings(), {config} = run, volume = config.masterVolume;
    tapPad(run, GamepadButton.DPadLeft);
    const lowered = config.masterVolume;
    tapPad(run, GamepadButton.DPadRight);
    expect(lowered < volume && config.masterVolume === volume && focusedName(run) === VOLUME_FIELD, `left and right move the volume slider (${volume}, ${lowered}, ${config.masterVolume})`);
    run.driver.tiltStick(GamepadAxis.LeftX, -FULL_TILT);
    run.driver.step(STICK_REPEAT_FRAMES);
    run.driver.tiltStick(GamepadAxis.LeftX, STICK_AT_REST);
    run.driver.step(SETTLE_FRAMES);
    expect(config.masterVolume < lowered, `holding the left stick keeps lowering it (${config.masterVolume})`);

    moveTo(run, SCALE_FIELD);
    const scale = config.uiScale;
    tapPad(run, GamepadButton.DPadRight);
    const raised = config.uiScale;
    tapPad(run, GamepadButton.DPadLeft);
    expect(raised > scale && config.uiScale === scale, `right and left step a number (${scale}, ${raised}, ${config.uiScale})`);

    moveTo(run, FPS_FIELD);
    const toggled = [GamepadButton.South, GamepadButton.DPadLeft, GamepadButton.DPadRight].map(button => {
        tapPad(run, button);
        return config.showFps;
    });
    expect(toggled.join() === "true,false,true", `confirm, left and right each flip a toggle (${toggled.join()})`);

    moveTo(run, PILOT_FIELD);
    const pilot = config.pilotName;
    for (const button of [GamepadButton.South, GamepadButton.DPadLeft, GamepadButton.DPadRight]) tapPad(run, button);
    expect(focusedName(run) === PILOT_FIELD && config.pilotName === pilot, "confirm, left and right leave the pilot name alone");
    tapPad(run, GamepadButton.DPadDown);
    expect(focusedName(run) === SEED_FIELD, "down leaves the pilot name for the seed, past the CUSTOM RUN header");
    tapPad(run, GamepadButton.East);
    expect(!settingsMenuOpen(run.world), "East closes the settings from a text field");
    run.world.stop();
}

async function checkChoice(): Promise<void> {
    log("--- the pad changes the font choice");
    const run = await openSettings(), {config} = run, font = config.glyphSource;
    moveTo(run, FONT_FIELD);
    tapPad(run, GamepadButton.DPadLeft);
    const stepped = config.glyphSource;
    tapPad(run, GamepadButton.DPadRight);
    expect(stepped !== font && config.glyphSource === font && !fontListOpen(run), `left and right change the choice in place (${font}, ${stepped})`);
    tapPad(run, GamepadButton.South);
    expect(fontListOpen(run), "confirm opens the list");
    tapPad(run, GamepadButton.DPadUp);
    expect(fontListOpen(run) && config.glyphSource === font, "up moves inside the list without choosing");
    tapPad(run, GamepadButton.South);
    expect(!fontListOpen(run) && config.glyphSource === stepped && focusedName(run) === FONT_FIELD, "confirm chooses, closes the list and returns to the row");
    tapPad(run, GamepadButton.South);
    tapPad(run, GamepadButton.East);
    expect(!fontListOpen(run) && settingsMenuOpen(run.world) && config.glyphSource === stepped && focusedName(run) === FONT_FIELD, "East closes only the list");
    tapPad(run, GamepadButton.East);
    expect(!settingsMenuOpen(run.world), "East again closes the settings");
    run.world.stop();
}

async function checkResetConfirm(): Promise<void> {
    log("--- the pad answers the reset question");
    const run = await openSettings(), {config} = run, volume = config.masterVolume;
    tapPad(run, GamepadButton.DPadLeft);
    const lowered = config.masterVolume;
    moveTo(run, SwarmSettingAction.Reset);
    tapPad(run, GamepadButton.South);
    const answers = [GamepadButton.DPadRight, GamepadButton.DPadRight, GamepadButton.DPadDown, GamepadButton.DPadUp].map(button => {
        tapPad(run, button);
        return focusedName(run);
    });
    expect(answers.every(answer => RESET_ANSWERS.includes(answer)) && RESET_ANSWERS.every(answer => answers.includes(answer)), `the d-pad stays on the two answers (${answers.join(", ")})`);
    tapPad(run, GamepadButton.East);
    expect(settingsMenuOpen(run.world) && focusedName(run) === SwarmSettingAction.Reset && config.masterVolume === lowered, "East closes only the question");
    tapPad(run, GamepadButton.South);
    for (let press = 0; press < RESET_ANSWERS.length && focusedName(run) !== SwarmSettingAction.ConfirmReset; press++) tapPad(run, GamepadButton.DPadRight);
    tapPad(run, GamepadButton.South);
    expect(config.masterVolume === volume, "confirming resets the volume");
    run.world.stop();
}

async function checkKeyboard(): Promise<void> {
    log("--- the keyboard still edits the fields");
    const run = await openSettings(), {config} = run;
    moveTo(run, PILOT_FIELD);
    const pilot = config.pilotName;
    tapKey(run, Key.End);
    tapKey(run, Key.Left);
    run.driver.tap(Key.S);
    typeText(run, LETTER);
    const inserted = pilot.slice(0, -1) + LETTER + pilot.slice(-1);
    expect(focusedName(run) === PILOT_FIELD && focusedText(run) === inserted, `Left moves the caret and S types into the pilot name (${focusedText(run)})`);
    tapKey(run, Key.Down);
    expect(focusedName(run) === PILOT_FIELD, "the down arrow stays in the pilot name");
    tapPad(run, GamepadButton.DPadDown);
    expect(focusedName(run) === SEED_FIELD, "the d-pad leaves a half-typed name");
    tapKey(run, Key.Tab);
    expect(focusedName(run) === LIVES_FIELD, "Tab moves to the next row");
    moveTo(run, BOMBS_FIELD);
    typeText(run, String(TYPED_BOMBS));
    tapPad(run, GamepadButton.DPadRight);
    expect(config.bomb.startBombs === BOMBS_AFTER_STEP && focusedText(run) === String(BOMBS_AFTER_STEP), `right steps from the typed number (${config.bomb.startBombs})`);
    tapKey(run, Key.Down);
    expect(config.bomb.startBombs === TYPED_BOMBS && focusedName(run) === BOMBS_FIELD, "the down arrow lowers a number and keeps the focus");
    tapKey(run, Key.Left);
    expect(config.bomb.startBombs === TYPED_BOMBS && focusedName(run) === BOMBS_FIELD, "the left arrow moves the caret in a number");
    run.world.stop();
}

async function main(): Promise<void> {
    await checkOrder();
    await checkValues();
    await checkChoice();
    await checkResetConfirm();
    await checkKeyboard();
    finishSwarmTest("swarm settings on a pad");
}

void main();

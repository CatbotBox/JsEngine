import {App, EntityQuery} from "../../../src/engine/core";
import type {Component, ComponentCtor, DebugWorld, Entity} from "../../../src/engine/core";
import {GamepadButton, hintValuesFor, InputDevice, InputMap, Key, PointerKind, TouchControls} from "../../../src/engine/input";
import {HALF} from "../../../src/engine/math/units";
import {MemorySaveDataStore, SaveData, saveDocumentText} from "../../../src/engine/saveData";
import type {SaveDataTexts} from "../../../src/engine/saveData";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {NOT_IN_TREE, UiFocus, UiRect, UiText, UiTreeIndex} from "../../../src/engine/ui";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {SwarmConfig, SwarmPhase} from "../../../demo/swarm/generated/resources";
import {projectInputActionNames} from "../../../demo/swarm/generated/inputActions";
import {ControlDevice} from "../../../demo/swarm/scripts/input/controls/controlCodes";
import {controlHintsOf} from "../../../demo/swarm/scripts/input/controls/reboundHints";
import {CONTROLS_DOCUMENT} from "../../../demo/swarm/scripts/progress/saveDocuments";
import {SwarmPauseAction} from "../../../demo/swarm/scripts/ui/pause/pauseComponents";
import {SwarmControlCell, SwarmControlPrompt, SwarmControlRow, SwarmControlsAction, SwarmControlsButton, SwarmControlsMenu} from "../../../demo/swarm/scripts/ui/settings/controls/controlsComponents";
import {SwarmSettingAction, SwarmSettingButton} from "../../../demo/swarm/scripts/ui/settings/settingsComponents";
import {SwarmTitleAction} from "../../../demo/swarm/scripts/ui/title/titleComponents";
import {pendingWorkSettled} from "../../support/demoFrameHashScripts";
import {startCellsDemo, SWARM_PROJECT} from "../../support/demoProjects";
import {TerminalScreen} from "../../support/terminalScreen";
import {projectPlatform, SwarmDriver} from "../../support/swarm/driver";
import {countOf} from "../../support/swarm/entities";
import {choosePauseAction, openPauseMenu, pauseMenuOpen, settingsMenuOpen} from "../../support/swarm/pauseChecks";
import {SwarmHostCommandLog} from "../../support/swarm/hostCommandLog";
import {DESKTOP_WINDOW, reportHostWindow} from "../../support/hostWindow";
import {expect, finishSwarmTest, log} from "../../support/swarm/report";
import {FIRE_FRAMES, NO_KEYS, SAFE_LIVES, SETTLE_FRAMES} from "../../support/swarm/testConstants";
import {focusTitleEntry, pressPointerAt, quitToTitle, startRunFromTitle} from "../../support/swarm/titleChecks";

const SMALL_TERMINAL = {columns: 80, rows: 24};
const FIRST_VERSION = 1;
const MOVE_FRAMES = 10;
const AUGMENT_CHOICES: readonly number[] = [0, 1, 2];
const CONTROLS_TITLE = "C O N T R O L S";
const BINDING_COUNT = 30;
const LAST_ROW_TEXT = "skip";
const FOOTER_TEXT = "RESET CONTROLS";
const NO_TEXTS: SaveDataTexts = new Map();
const SETTINGS_BUTTONS = 4;
const names = projectInputActionNames;

interface ControlsRun {
    readonly world: DebugWorld;
    readonly driver: SwarmDriver;
    readonly store: MemorySaveDataStore;
    readonly text: () => string;
}

async function startSwarm(texts: SaveDataTexts = NO_TEXTS): Promise<ControlsRun> {
    const terminal = new MemoryTerminal(SMALL_TERMINAL), screen = new TerminalScreen(SMALL_TERMINAL.columns, SMALL_TERMINAL.rows);
    const store = new MemorySaveDataStore(texts), world = new App({platform: projectPlatform()}).createDebugWorld();
    world.resources.insert(await SaveData.open(store));
    await startCellsDemo(world, new AnsiCellPresenter(terminal), SWARM_PROJECT);
    const hostCommands = new SwarmHostCommandLog();
    hostCommands.install(world);
    reportHostWindow(world, DESKTOP_WINDOW);
    const driver = new SwarmDriver(world, () => {
        hostCommands.drain();
        screen.write(terminal.text());
        terminal.clear();
    });
    driver.step(SETTLE_FRAMES);
    return {world, driver, store, text: () => screen.text()};
}

async function savedTexts(run: ControlsRun): Promise<SaveDataTexts> {
    await run.world.resources.get(SaveData).flush();
    return run.store.texts;
}

async function savedControls(run: ControlsRun): Promise<string> {
    const text = (await savedTexts(run)).get(CONTROLS_DOCUMENT.key);
    return text === undefined ? "none" : JSON.stringify(JSON.parse(text).data);
}

function tap(run: ControlsRun, key: Key): void {
    run.driver.tap(key);
    run.driver.step(SETTLE_FRAMES);
}

function tapPad(run: ControlsRun, button: GamepadButton): void {
    run.driver.tapPad(button);
    run.driver.step(SETTLE_FRAMES);
}

function entityWhere<T extends Component>(world: DebugWorld, type: ComponentCtor<T>, matches: (component: T) => boolean): Entity {
    const query = new EntityQuery(world, [type]), found: Entity[] = [];
    query.stream({read: {component: type}}, {includeEntity: true}).forEach(({entity, component}) => {
        if (matches(component as T)) found.push(entity);
    });
    query.dispose();
    if (found.length !== 1) throw new Error(`expected one matching ${type.name}, found ${found.length}`);
    return found[0];
}

function cellOf(run: ControlsRun, action: string, device: ControlDevice): Entity {
    const row = entityWhere(run.world, SwarmControlRow, each => each.action === action);
    return entityWhere(run.world, SwarmControlCell, each => each.row === row && each.device === device);
}

function cellText(run: ControlsRun, action: string, device: ControlDevice = ControlDevice.Key): string | undefined {
    return run.world.entityManager.getComponent<UiText>(cellOf(run, action, device), UiText)?.text;
}

function press(run: ControlsRun, entity: Entity): void {
    run.world.resources.get(UiFocus).focus(entity);
    run.driver.step();
    tap(run, Key.Enter);
}

function click(run: ControlsRun, entity: Entity): void {
    const rect = run.world.entityManager.getComponent<UiRect>(entity, UiRect), tree = run.world.resources.get(UiTreeIndex), node = tree.indexOf(entity);
    if (rect === undefined || node === NOT_IN_TREE) throw new Error("the entity to click is not laid out");
    const scale = tree.scaleOf(node);
    pressPointerAt(run.world, run.driver, (rect.x + rect.width * HALF) * scale, (rect.y + rect.height * HALF) * scale, PointerKind.Mouse);
}

function settingsButton(run: ControlsRun, action: SwarmSettingAction): Entity {
    return entityWhere(run.world, SwarmSettingButton, each => each.action === action);
}

function controlsButton(run: ControlsRun, action: SwarmControlsAction): Entity {
    return entityWhere(run.world, SwarmControlsButton, each => each.action === action);
}

function controlsOpen(run: ControlsRun): boolean {
    return countOf(run.world, SwarmControlsMenu) > 0;
}

function capturing(run: ControlsRun): boolean {
    return countOf(run.world, SwarmControlPrompt) > 0;
}

function openControls(run: ControlsRun): void {
    if (!settingsMenuOpen(run.world)) tap(run, Key.O);
    press(run, settingsButton(run, SwarmSettingAction.Controls));
}

function closeControls(run: ControlsRun): void {
    tap(run, Key.Escape);
    tap(run, Key.Escape);
}

function rebind(run: ControlsRun, action: string, key: Key): void {
    press(run, cellOf(run, action, ControlDevice.Key));
    tap(run, key);
}

function rebindPad(run: ControlsRun, action: string, button: GamepadButton): void {
    press(run, cellOf(run, action, ControlDevice.Pad));
    tapPad(run, button);
}

function boundKeys(run: ControlsRun, action: string): string {
    return run.world.resources.get(InputMap).actions.find(each => each.name === action)!.keys.join();
}

function allBindings(run: ControlsRun): string {
    return JSON.stringify(run.world.resources.get(InputMap).actions.map(action => [action.name, action.keys, action.gamepadButtons]));
}

function shownHints(run: ControlsRun, device: InputDevice = InputDevice.Keyboard): string {
    return JSON.stringify(hintValuesFor(controlHintsOf(run.world), device));
}

function movedBy(run: ControlsRun, key: Key): {readonly x: number, readonly y: number} {
    const before = run.driver.shipPosition();
    run.driver.hold([key]);
    run.driver.step(MOVE_FRAMES);
    run.driver.hold(NO_KEYS);
    run.driver.step();
    const after = run.driver.shipPosition();
    return {x: after.x - before.x, y: after.y - before.y};
}

async function startSafeRun(run: ControlsRun): Promise<void> {
    await startRunFromTitle(run.driver);
    run.driver.state.lives = SAFE_LIVES;
}

async function checkKeys(): Promise<void> {
    log("--- keys are captured, swapped, refused and cancelled");
    const run = await startSwarm(), shipped = allBindings(run), config = run.world.resources.get(SwarmConfig);
    expect(shownHints(run) === JSON.stringify(hintValuesFor(config.hud.hints, InputDevice.Keyboard)), "with the shipped controls every hint is the configured one");
    openControls(run);
    expect(run.text().includes(CONTROLS_TITLE) && run.text().includes(LAST_ROW_TEXT) && run.text().includes(FOOTER_TEXT), "CONTROLS in the settings opens the controls screen, whole at 80x24");
    expect(countOf(run.world, SwarmControlCell) === BINDING_COUNT, `it lists ${BINDING_COUNT} bindings`);
    press(run, cellOf(run, names.moveUp, ControlDevice.Key));
    expect(capturing(run) && run.text().includes("press a key for move up..."), "a cell asks for a key");
    const focusBefore = cellOf(run, names.moveUp, ControlDevice.Key);
    tap(run, Key.I);
    expect(!capturing(run) && cellText(run, names.moveUp) === "I" && run.text().includes("move up is now I"), `the pressed key is bound and shown (${cellText(run, names.moveUp)})`);
    expect(run.world.resources.get(UiFocus).focused === focusBefore, "focus returns to the cell");

    rebind(run, names.moveDown, Key.Down);
    expect(cellText(run, names.moveDown) === "DOWN" && cellText(run, names.fireDown) === "S" && run.text().includes("fire down moved to S"), "a key of another action swaps the two and says so");
    expect(run.world.resources.get(UiFocus).focused === cellOf(run, names.moveDown, ControlDevice.Key), "capturing an arrow key does not move the focus");

    const beforeRefusal = allBindings(run);
    press(run, cellOf(run, names.bomb, ControlDevice.Key));
    for (const reserved of [Key.F11, Key.Enter, Key.Tab]) {
        tap(run, reserved);
        expect(capturing(run) && run.text().includes("cannot be used") && allBindings(run) === beforeRefusal, `${reserved} is refused and the prompt stays`);
    }
    tap(run, Key.Escape);
    expect(!capturing(run) && controlsOpen(run) && allBindings(run) === beforeRefusal, "Escape cancels the capture only");
    press(run, cellOf(run, names.bomb, ControlDevice.Key));
    click(run, controlsButton(run, SwarmControlsAction.CancelCapture));
    expect(!capturing(run) && controlsOpen(run) && allBindings(run) === beforeRefusal, "a click on CANCEL cancels too");
    click(run, cellOf(run, names.bomb, ControlDevice.Key));
    expect(capturing(run), "a click on a cell starts a capture");
    tap(run, Key.O);
    expect(!capturing(run) && controlsOpen(run) && settingsMenuOpen(run.world) && boundKeys(run, names.bomb) === Key.O, "capturing O, which opens the settings, binds it and closes nothing");
    rebind(run, names.reroll, Key.Num1);
    expect(cellText(run, names.reroll) === "1/4" && cellText(run, names.chooseFirstAugment) === "R", `reroll keeps its second key when it swaps (${cellText(run, names.reroll)}, ${cellText(run, names.chooseFirstAugment)})`);
    expect(await savedControls(run) === JSON.stringify({key: {moveUp: Key.I, moveDown: Key.Down, fireDown: Key.S, bomb: Key.O, reroll: Key.Num1, chooseFirstAugment: Key.R}, pad: {}}), `only the changes are saved (${await savedControls(run)})`);

    click(run, controlsButton(run, SwarmControlsAction.ResetControls));
    expect(allBindings(run) === shipped && cellText(run, names.moveUp) === "W" && await savedControls(run) === "none", "RESET CONTROLS restores the shipped map and removes the save");
    closeControls(run);
    expect(!controlsOpen(run) && !settingsMenuOpen(run.world), "Escape closes the controls, then the settings");
    run.world.stop();
}

async function checkPlay(): Promise<void> {
    log("--- a run follows the new keys, hints and saves");
    const run = await startSwarm(), {world, driver} = run, state = driver.state;
    openControls(run);
    rebind(run, names.moveUp, Key.I);
    rebind(run, names.fireRight, Key.L);
    rebind(run, names.bomb, Key.F);
    rebind(run, names.chooseFirstAugment, Key.J);
    rebind(run, names.pause, Key.P);
    closeControls(run);
    expect(focusTitleEntry(world, driver, SwarmTitleAction.HowToPlay), "the arrows still move through the title menu");
    tap(run, Key.Enter);
    expect(["IASD", "UP LEFT DOWN L", "J 2 3 R X", "pause (ESC quits from the title)"].every(shown => run.text().includes(shown)), "HOW TO PLAY names the new keys");
    tap(run, Key.Enter);
    expect(focusTitleEntry(world, driver, SwarmTitleAction.Play), "back to PLAY");
    await startSafeRun(run);
    expect(state.phase === SwarmPhase.Playing && driver.runUntil(() => run.text().includes("TIP  IASD to move, UP LEFT DOWN L to aim and fire"), () => undefined), "Enter still starts, and the tip names the new keys");
    expect(movedBy(run, Key.I).y !== 0 && movedBy(run, Key.W).y === 0, "I moves the ship up and W no longer does");
    const bombs = driver.state.bombs;
    tap(run, Key.Space);
    const afterOldKey = driver.state.bombs;
    tap(run, Key.F);
    expect(afterOldKey === bombs && driver.state.bombs === bombs - 1, `F bombs and Space does not (${bombs}, ${afterOldKey}, ${driver.state.bombs})`);
    driver.hold([Key.L]);
    driver.step(FIRE_FRAMES);
    driver.hold(NO_KEYS);
    expect(driver.bulletCount() > 0, "L fires");

    tap(run, Key.P);
    expect(pauseMenuOpen(world), "P pauses");
    tap(run, Key.P);
    expect(!pauseMenuOpen(world), "P resumes");
    openPauseMenu(driver);
    expect(pauseMenuOpen(world), "Escape still pauses");
    choosePauseAction(world, driver, SwarmPauseAction.Settings);
    driver.step(SETTLE_FRAMES);
    const bombsPaused = driver.state.bombs;
    openControls(run);
    rebind(run, names.moveLeft, Key.K);
    rebind(run, names.bomb, Key.G);
    expect(controlsOpen(run) && driver.state.bombs === bombsPaused && state.paused, "the controls open from the pause menu and a captured key does not act on the paused run");
    closeControls(run);
    expect(pauseMenuOpen(world), "closing the settings returns to the pause menu");
    tap(run, Key.Escape);
    expect(!state.paused && movedBy(run, Key.K).x < 0, "the key bound during the pause works after it");

    state.phase = SwarmPhase.Choosing;
    state.augmentChoices = [...AUGMENT_CHOICES];
    driver.step(SETTLE_FRAMES);
    expect(run.text().includes("press J, 2 or 3") && run.text().includes("[J]"), "the augment choice names the new pick key");
    tap(run, Key.Num1);
    const stillChoosing = state.phase === SwarmPhase.Choosing;
    tap(run, Key.J);
    expect(stillChoosing && state.phase !== SwarmPhase.Choosing, "J picks and 1 no longer does");

    expect(await quitToTitle(world, driver), "the run ends at the title");
    openControls(run);
    tap(run, Key.Escape);
    press(run, settingsButton(run, SwarmSettingAction.ResetProgress));
    const beforeReset = await savedControls(run);
    press(run, settingsButton(run, SwarmSettingAction.ConfirmReset));
    expect(beforeReset !== "none" && await savedControls(run) === beforeReset && boundKeys(run, names.moveUp) === Key.I, "RESET PROGRESS leaves the controls alone");
    const bindings = allBindings(run), hints = shownHints(run), texts = await savedTexts(run);
    world.stop();
    const again = await startSwarm(texts);
    expect(allBindings(again) === bindings && shownHints(again) === hints, "a restart loads the same bindings and hints");
    again.world.stop();
}

async function checkFallbacks(): Promise<void> {
    log("--- menus work whatever the keys are bound to");
    const run = await startSwarm(), {world, driver} = run, state = driver.state;
    openControls(run);
    rebind(run, names.pause, Key.Down);
    rebind(run, names.bomb, Key.R);
    closeControls(run);
    await startSafeRun(run);
    tap(run, Key.Down);
    expect(pauseMenuOpen(world), "pause on the down arrow pauses");
    tap(run, Key.Down);
    expect(pauseMenuOpen(world), "in the pause menu the down arrow navigates instead of resuming");
    tap(run, Key.Escape);
    expect(!pauseMenuOpen(world), "Escape resumes");
    state.phase = SwarmPhase.GameOver;
    driver.step(SETTLE_FRAMES);
    tap(run, Key.R);
    expect(state.phase === SwarmPhase.GameOver, "R as the bomb key does not restart just after the run ends");
    expect(driver.runUntil(() => state.phase === SwarmPhase.Playing, () => driver.tap(Key.R)), "R restarts once the game over buttons accept presses");
    world.stop();
}

function shownTouchControls({world}: ControlsRun): string {
    const {leftStick, rightStick, buttons} = world.resources.get(TouchControls);
    return [...leftStick ? ["left"] : [], ...rightStick ? ["right"] : [], ...buttons.map(({button}) => GamepadButton[button])].join(" ");
}

async function checkPad(): Promise<void> {
    log("--- pad buttons are rebound with the pad alone");
    const run = await startSwarm(), {world, driver} = run;
    driver.connectPad();
    tapPad(run, GamepadButton.North);
    for (let press = 0; press < SETTINGS_BUTTONS; press++) tapPad(run, GamepadButton.DPadUp);
    tapPad(run, GamepadButton.South);
    expect(controlsOpen(run), "the pad reaches CONTROLS in the settings and opens it");
    tapPad(run, GamepadButton.DPadRight);
    expect(world.resources.get(UiFocus).focused === cellOf(run, names.moveUp, ControlDevice.Pad), "the d-pad moves to the pad column");
    tapPad(run, GamepadButton.South);
    expect(capturing(run) && run.text().includes("press a pad button for move up"), "South on a pad cell asks for a button");
    tapPad(run, GamepadButton.Start);
    expect(capturing(run) && run.text().includes("START cannot be used"), "Start is refused");
    tapPad(run, GamepadButton.Select);
    expect(!capturing(run) && controlsOpen(run), "Select cancels");
    rebindPad(run, names.bomb, GamepadButton.East);
    expect(controlsOpen(run) && cellText(run, names.bomb, ControlDevice.Pad) === "EAST" && cellText(run, names.chooseThirdAugment, ControlDevice.Pad) === "SOUTH",
        "East is captured without going back, and swaps with pick 3");
    rebindPad(run, names.fireUp, GamepadButton.East);
    expect(cellText(run, names.fireUp, ControlDevice.Pad) === "EAST" && cellText(run, names.bomb, ControlDevice.Pad) === "RT", `an action displaced by one with no button gets a spare (${cellText(run, names.bomb, ControlDevice.Pad)})`);
    tapPad(run, GamepadButton.East);
    expect(!controlsOpen(run) && settingsMenuOpen(world), "East goes back to the settings");
    tap(run, Key.Escape);
    expect(JSON.parse(shownHints(run, InputDevice.Gamepad)).bomb === "RT" && JSON.parse(shownHints(run, InputDevice.Keyboard)).bomb === "SPACE", "only the pad's hint changes");
    await startSafeRun(run);
    const bombs = driver.state.bombs;
    tapPad(run, GamepadButton.South);
    const afterOldButton = driver.state.bombs;
    tapPad(run, GamepadButton.RightTrigger);
    expect(afterOldButton === bombs && driver.state.bombs === bombs - 1, "RT bombs and South does not");
    expect(world.resources.get(TouchControls).buttons.some(button => button.button === GamepadButton.RightTrigger && button.label === "BOMB"), "the touch BOMB button follows");
    expect(shownTouchControls(run) === "left right RightTrigger Start", `a run shows both touch sticks and their buttons (${shownTouchControls(run)})`);
    tapPad(run, GamepadButton.Start);
    expect(pauseMenuOpen(world), "Start pauses");
    driver.step(SETTLE_FRAMES);
    expect(shownTouchControls(run) === "Start", `the pause menu leaves only the touch pause button (${shownTouchControls(run)})`);
    world.stop();
}

async function checkBadSaves(): Promise<void> {
    log("--- saved controls that do not fit are ignored");
    const fresh = await startSwarm(), shipped = allBindings(fresh);
    fresh.world.stop();
    const saved = {
        key: {moveUp: Key.I, moveDown: "NoSuchKey", bomb: Key.Escape, noSuchAction: Key.J, start: Key.K, moveRight: Key.S},
        pad: {bomb: "Start", pause: "NoSuchButton"},
    };
    const run = await startSwarm(new Map([[CONTROLS_DOCUMENT.key, saveDocumentText(FIRST_VERSION, saved)]]));
    expect(boundKeys(run, names.moveUp) === Key.I, "the one fitting key is kept");
    openControls(run);
    rebind(run, names.moveUp, Key.W);
    expect(allBindings(run) === shipped, "everything else is as shipped: unknown keys, actions and buttons, reserved keys and a key used twice");
    run.world.stop();
    for (const text of ["not json", saveDocumentText(FIRST_VERSION, "text"), saveDocumentText(FIRST_VERSION, {key: [], pad: null})]) {
        const broken = await startSwarm(new Map([[CONTROLS_DOCUMENT.key, text]]));
        expect(allBindings(broken) === shipped, `a save of ${text.slice(0, SMALL_TERMINAL.rows)} gives the shipped controls`);
        broken.world.stop();
    }
}

async function main(): Promise<void> {
    await checkKeys();
    await checkPlay();
    await checkFallbacks();
    await checkPad();
    await checkBadSaves();
    await pendingWorkSettled();
    finishSwarmTest("swarm controls");
}

void main();

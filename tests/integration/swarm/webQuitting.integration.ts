import {App, EntityQuery} from "../../../src/engine/core";
import type {DebugWorld, Entity} from "../../../src/engine/core";
import {GamepadButton, Key} from "../../../src/engine/input";
import type {Modifiers} from "../../../src/engine/input";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import type {MemoryPlatform} from "../../../src/engine/testing/memoryPlatform";
import {Parent} from "../../../src/engine/translation";
import {NOT_IN_TREE, UiFocus, UiRect, UiTreeIndex} from "../../../src/engine/ui";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {SwarmConfig, SwarmPhase} from "../../../demo/swarm/generated/config";
import {projectInputActionNames} from "../../../demo/swarm/generated/inputActions";
import {quitConfirmArmed} from "../../../demo/swarm/scripts/flow/quitConfirm";
import {ControlDevice, padCodeOf} from "../../../demo/swarm/scripts/input/controls/controlCodes";
import {assignSwarmControl, resetSwarmControls} from "../../../demo/swarm/scripts/input/controls/swarmControls";
import {SwarmPauseAction, SwarmPauseButton} from "../../../demo/swarm/scripts/ui/pause/pauseComponents";
import {SwarmTitleAction, SwarmTitleButton} from "../../../demo/swarm/scripts/ui/title/titleComponents";
import {pendingWorkSettled} from "../../support/demoFrameHashScripts";
import {startCellsDemo, SWARM_PROJECT} from "../../support/demoProjects";
import {projectPlatform, SwarmDriver} from "../../support/swarm/driver";
import {SwarmHostCommandLog} from "../../support/swarm/hostCommandLog";
import {BROWSER_PAGE, DESKTOP_WINDOW, reportHostWindow} from "../../support/swarm/hostWindow";
import {choosePauseAction, openPauseMenu, pauseMenuOpen, settingsMenuOpen} from "../../support/swarm/pauseChecks";
import {expect, finishSwarmTest, log} from "../../support/swarm/report";
import {FRAME_MS, LINE_BREAK, NO_KEYS, SETTLE_FRAMES, TERMINAL_SIZE} from "../../support/swarm/testConstants";
import {focusTitleEntry, quitToTitle, startRunFromTitle, titleButtonOf} from "../../support/swarm/titleChecks";
import {TerminalScreen} from "../../support/terminalScreen";

const HostKind = {
    Browser: "browser",
    Desktop: "desktop",
    Unknown: "unknown host",
    Terminal: "terminal",
} as const;

type HostKind = typeof HostKind[keyof typeof HostKind];

const CTRL: Modifiers = {ctrl: true, alt: false, shift: false, meta: false};
const QUIT_TEXT = /quit/i;
const QUIT_TO_TITLE = "QUIT TO TITLE";
const QUIT_GAME = "QUIT GAME";
const QUIT = "QUIT";
const SETTINGS = "SETTINGS";
const RESUME = "RESUME";
const KEY_QUIT_HINT = "ESC to quit";
const PAD_QUIT_HINT = "EAST to quit";
const KEY_QUIT_FROM_TITLE = "pause (quits from the title)";
const REBOUND_QUIT_FROM_TITLE = "pause (ESC quits from the title)";
const ARMED_TEXT = "press EAST again to quit";
const RESTART_BY_KEY = "press R to restart";
const RESTART_BY_PAD = "press START to restart";
const PAUSE_EFFECT = "pause";
const PANEL_BORDER = "│";
const NOTHING = "";
const NO_QUITS = 0;
const ONE_QUIT = 1;
const MAX_TITLE_FRAMES = 30;
const DELAY_MARGIN_FRAMES = 4;
const NAVIGATE_SOUND = "uiNavigate.wav";

interface Game {
    readonly world: DebugWorld;
    readonly driver: SwarmDriver;
    readonly platform: MemoryPlatform;
    readonly sounds: SwarmHostCommandLog;
    readonly frames: string[];
    readonly armedFrames: number[];
}

async function startGame(host: HostKind): Promise<Game> {
    const terminal = new MemoryTerminal(TERMINAL_SIZE), screen = new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows);
    const platform = projectPlatform(), world = new App({platform}).createDebugWorld();
    const sounds = new SwarmHostCommandLog(), frames: string[] = [], armedFrames: number[] = [];
    if (host !== HostKind.Terminal) sounds.install(world);
    await startCellsDemo(world, new AnsiCellPresenter(terminal), SWARM_PROJECT);
    const driver = new SwarmDriver(world, () => {
        screen.write(terminal.text());
        terminal.clear();
        sounds.drain();
        if (quitConfirmArmed(world)) armedFrames.push(frames.length);
        frames.push(screen.text());
    });
    driver.connectPad();
    driver.step(SETTLE_FRAMES);
    return {world, driver, platform, sounds, frames, armedFrames};
}

function report(game: Game, needsPlayerAction: boolean): void {
    reportHostWindow(game.world, needsPlayerAction);
    game.driver.step(SETTLE_FRAMES);
}

function screenOf({frames}: Game): string {
    return frames[frames.length - 1];
}

function rowsOf(game: Game): string[] {
    return screenOf(game).replaceAll(PANEL_BORDER, NOTHING).split(LINE_BREAK).map(row => row.trim());
}

function quitTextIn(frame: string): string | undefined {
    return frame.replaceAll(QUIT_TO_TITLE, NOTHING).split(LINE_BREAK).find(row => QUIT_TEXT.test(row))?.trim();
}

function quitsOf({platform}: Game): number {
    return platform.quitCount;
}

function firstQuitText({frames}: Game): string | undefined {
    const index = frames.findIndex(frame => quitTextIn(frame) !== undefined);
    return index < 0 ? undefined : `frame ${index}: ${quitTextIn(frames[index])}`;
}

function firstFrameWith({frames}: Game, text: string): string {
    return frames.find(frame => frame.includes(text)) ?? NOTHING;
}

function tapKey({driver}: Game, key: Key): void {
    driver.tap(key);
    driver.step(SETTLE_FRAMES);
}

function tapPad({driver}: Game, button: GamepadButton): void {
    driver.tapPad(button);
    driver.step(SETTLE_FRAMES);
}

function tapEveryQuitInput(game: Game): void {
    for (const key of [Key.Escape, Key.Escape]) tapKey(game, key);
    game.driver.tap(Key.C, CTRL);
    game.driver.step(SETTLE_FRAMES);
    for (const button of [GamepadButton.East, GamepadButton.East]) tapPad(game, button);
}

function pauseButtonOf(world: DebugWorld, action: SwarmPauseAction): Entity {
    const query = new EntityQuery(world, [SwarmPauseButton]), found: Entity[] = [];
    query.stream({read: {button: SwarmPauseButton}}, {includeEntity: true, includeDisabled: true}).forEach(({entity, button}) => {
        if (button.action === action) found.push(entity);
    });
    query.dispose();
    if (found.length !== 1) throw new Error(`expected one pause ${action} button, found ${found.length}`);
    return found[0];
}

function inUiTree(world: DebugWorld, entity: Entity): boolean {
    return world.resources.get(UiTreeIndex).indexOf(entity) !== NOT_IN_TREE;
}

function endsItsMenu(world: DebugWorld, entity: Entity): boolean {
    const entityManager = world.entityManager, menu = entityManager.getComponent<Parent>(entity, Parent)!.entity;
    const button = entityManager.getComponent<UiRect>(entity, UiRect)!, panel = entityManager.getComponent<UiRect>(menu, UiRect)!;
    return button.y + button.height === panel.y + panel.height;
}

function focused(world: DebugWorld): Entity {
    return world.resources.getOrCreate(UiFocus).focused;
}

async function startRun({driver}: Game): Promise<void> {
    await startRunFromTitle(driver);
    driver.runUntil(() => driver.state.phase === SwarmPhase.Playing, () => driver.hold(NO_KEYS));
    driver.step(SETTLE_FRAMES);
}

function endRun({world, driver}: Game): void {
    driver.state.phase = SwarmPhase.GameOver;
    driver.step(Math.ceil(world.resources.get(SwarmConfig).hud.gameOver.confirmDelayMs / FRAME_MS) + DELAY_MARGIN_FRAMES);
}

async function titleFromGameOver(game: Game): Promise<boolean> {
    const {driver} = game;
    tapKey(game, Key.D);
    tapKey(game, Key.Enter);
    for (let frame = 0; frame < MAX_TITLE_FRAMES && driver.state.phase !== SwarmPhase.Title; frame++) {
        await pendingWorkSettled();
        driver.step();
    }
    await pendingWorkSettled();
    driver.step(SETTLE_FRAMES);
    return driver.state.phase === SwarmPhase.Title;
}

function checkTitleWithoutQuitting(game: Game, host: HostKind): void {
    const {world, driver} = game, settings = titleButtonOf(world, SwarmTitleAction.Settings), ship = titleButtonOf(world, SwarmTitleAction.Ship);
    expect(!inUiTree(world, titleButtonOf(world, SwarmTitleAction.Quit)) && endsItsMenu(world, settings), `${host}: the title menu ends at SETTINGS`);
    const reached = focusTitleEntry(world, driver, SwarmTitleAction.Settings);
    tapKey(game, Key.Down);
    const wrappedDown = focused(world) === ship;
    tapKey(game, Key.Up);
    const wrappedUp = focused(world) === settings;
    tapPad(game, GamepadButton.DPadDown);
    const padWrappedDown = focused(world) === ship;
    tapPad(game, GamepadButton.DPadUp);
    expect(reached && wrappedDown && wrappedUp && padWrappedDown && focused(world) === settings, `${host}: keys and pad wrap between SETTINGS and the ship row`);
    const navigations = game.sounds.playsOf(NAVIGATE_SOUND).length;
    tapEveryQuitInput(game);
    expect(driver.state.phase === SwarmPhase.Title && game.sounds.playsOf(NAVIGATE_SOUND).length === navigations, `${host}: Escape, Ctrl+C and the pad's East do nothing on the title and play no sound`);
    tapKey(game, Key.Enter);
    const opened = settingsMenuOpen(world);
    tapKey(game, Key.Escape);
    expect(opened && !settingsMenuOpen(world), `${host}: Escape still closes the settings`);
}

function showsCleanPauseControl(game: Game, label: string): boolean {
    return rowsOf(game).some(row => row.startsWith(label) && row.slice(label.length).trim() === PAUSE_EFFECT);
}

function checkHowToPlayWithoutQuitting(game: Game, host: HostKind): void {
    const {world, driver} = game;
    focusTitleEntry(world, driver, SwarmTitleAction.HowToPlay);
    tapKey(game, Key.Enter);
    const keys = showsCleanPauseControl(game, "ESC");
    tapPad(game, GamepadButton.RightStick);
    expect(keys && showsCleanPauseControl(game, "START"), `${host}: HOW TO PLAY says only "pause" for keys and pad`);
    assignSwarmControl(world, ControlDevice.Key, projectInputActionNames.pause, Key.P);
    assignSwarmControl(world, ControlDevice.Pad, projectInputActionNames.pause, padCodeOf(GamepadButton.LeftStick));
    driver.step(SETTLE_FRAMES);
    const reboundPad = rowsOf(game).some(row => row.endsWith(` ${PAUSE_EFFECT}`));
    tapKey(game, Key.Z);
    expect(reboundPad && showsCleanPauseControl(game, "P"), `${host}: and with pause rebound`);
    resetSwarmControls(world);
    tapKey(game, Key.Enter);
    focusTitleEntry(world, driver, SwarmTitleAction.Play);
}

async function checkPauseWithoutQuitting(game: Game, host: HostKind): Promise<void> {
    const {world, driver} = game;
    openPauseMenu(driver);
    const quitToTitleButton = pauseButtonOf(world, SwarmPauseAction.QuitToTitle), resume = pauseButtonOf(world, SwarmPauseAction.Resume);
    expect(pauseMenuOpen(world) && !inUiTree(world, pauseButtonOf(world, SwarmPauseAction.QuitGame)) && endsItsMenu(world, quitToTitleButton) && screenOf(game).includes(QUIT_TO_TITLE),
        `${host}: the pause menu ends at QUIT TO TITLE`);
    tapKey(game, Key.Up);
    const wrappedUp = focused(world) === quitToTitleButton;
    tapKey(game, Key.Down);
    const wrappedDown = focused(world) === resume;
    tapPad(game, GamepadButton.DPadUp);
    expect(wrappedUp && wrappedDown && focused(world) === quitToTitleButton, `${host}: keys and pad wrap between RESUME and QUIT TO TITLE`);
    driver.tap(Key.C, CTRL);
    driver.step(SETTLE_FRAMES);
    expect(pauseMenuOpen(world), `${host}: Ctrl+C leaves the pause menu open`);
    tapKey(game, Key.Escape);
    expect(!pauseMenuOpen(world), `${host}: Escape still resumes`);
    expect(await quitToTitle(world, driver), `${host}: QUIT TO TITLE returns to the title`);
}

async function checkGameOverWithoutQuitting(game: Game, host: HostKind): Promise<void> {
    endRun(game);
    tapKey(game, Key.Z);
    const keys = rowsOf(game).includes(RESTART_BY_KEY);
    tapPad(game, GamepadButton.RightStick);
    expect(keys && rowsOf(game).includes(RESTART_BY_PAD), `${host}: game over names only restarting for keys and pad`);
    const navigations = game.sounds.playsOf(NAVIGATE_SOUND).length;
    tapEveryQuitInput(game);
    expect(game.driver.state.phase === SwarmPhase.GameOver && game.sounds.playsOf(NAVIGATE_SOUND).length === navigations, `${host}: Escape, Ctrl+C and the pad's East do nothing at game over`);
    expect(await titleFromGameOver(game), `${host}: TITLE returns to the title`);
}

async function checkNeverQuits(host: HostKind): Promise<void> {
    log(`--- ${host}: nothing about quitting is shown and nothing quits`);
    const game = await startGame(host);
    if (host === HostKind.Browser) report(game, BROWSER_PAGE);
    checkTitleWithoutQuitting(game, host);
    checkHowToPlayWithoutQuitting(game, host);
    await startRun(game);
    await checkPauseWithoutQuitting(game, host);
    await startRun(game);
    await checkGameOverWithoutQuitting(game, host);
    expect(firstQuitText(game) === undefined, `${host}: none of the ${game.frames.length} frames shows quitting (${firstQuitText(game) ?? "clean"})`);
    expect(game.armedFrames.length === 0 && quitsOf(game) === NO_QUITS, `${host}: the confirmation never arms and nothing quits (${game.armedFrames.length} frames, ${game.platform.quitCount} quits)`);
    game.world.stop();
}

async function checkBrowserDisarms(): Promise<void> {
    log("--- a browser report disarms the confirmation");
    const game = await startGame(HostKind.Desktop);
    report(game, DESKTOP_WINDOW);
    tapPad(game, GamepadButton.East);
    const armed = quitConfirmArmed(game.world);
    report(game, BROWSER_PAGE);
    expect(armed && !quitConfirmArmed(game.world) && quitTextIn(screenOf(game)) === undefined, "the armed prompt and the QUIT button go away");
    game.world.stop();
}

async function checkDesktopReport(): Promise<void> {
    log("--- a desktop window gains the quit items with its report, on whatever is open");
    const title = await startGame(HostKind.Desktop);
    expect(firstQuitText(title) === undefined, "nothing about quitting is shown before the report");
    report(title, DESKTOP_WINDOW);
    expect(rowsOf(title).some(row => row.endsWith(QUIT)), "the title gains QUIT");
    title.world.stop();

    const howToPlay = await startGame(HostKind.Desktop);
    focusTitleEntry(howToPlay.world, howToPlay.driver, SwarmTitleAction.HowToPlay);
    tapKey(howToPlay, Key.Enter);
    const cleanBefore = firstQuitText(howToPlay) === undefined;
    report(howToPlay, DESKTOP_WINDOW);
    expect(cleanBefore && screenOf(howToPlay).includes(KEY_QUIT_FROM_TITLE), "an open HOW TO PLAY gains its quit note");
    howToPlay.world.stop();

    const paused = await startGame(HostKind.Desktop);
    await startRun(paused);
    openPauseMenu(paused.driver);
    const pauseCleanBefore = firstQuitText(paused) === undefined;
    report(paused, DESKTOP_WINDOW);
    expect(pauseCleanBefore && screenOf(paused).includes(QUIT_GAME), "an open pause menu gains QUIT GAME");
    paused.world.stop();

    const over = await startGame(HostKind.Desktop);
    await startRun(over);
    endRun(over);
    const overCleanBefore = firstQuitText(over) === undefined;
    report(over, DESKTOP_WINDOW);
    expect(overCleanBefore && screenOf(over).includes(KEY_QUIT_HINT), "a shown game over gains its quit hint");
    over.world.stop();
}

async function startQuittingGame(host: HostKind): Promise<Game> {
    const game = await startGame(host);
    if (host === HostKind.Desktop) report(game, DESKTOP_WINDOW);
    return game;
}

async function checkQuitsOnTitle(host: HostKind): Promise<void> {
    const escape = await startQuittingGame(host);
    tapKey(escape, Key.Escape);
    expect(quitsOf(escape) === ONE_QUIT, `${host}: Escape on the title quits`);

    const button = await startQuittingGame(host);
    const reached = focusTitleEntry(button.world, button.driver, SwarmTitleAction.Quit);
    button.driver.tap(Key.Enter);
    button.driver.step();
    expect(reached && quitsOf(button) === ONE_QUIT, `${host}: the title's QUIT quits`);

    const pad = await startQuittingGame(host);
    tapPad(pad, GamepadButton.East);
    const asked = quitConfirmArmed(pad.world) && screenOf(pad).includes(ARMED_TEXT) && quitsOf(pad) === NO_QUITS;
    pad.driver.tapPad(GamepadButton.East);
    pad.driver.step();
    expect(asked && quitsOf(pad) === ONE_QUIT, `${host}: East on the title asks, and a second East quits`);
}

async function checkQuitTexts(host: HostKind): Promise<void> {
    const game = await startQuittingGame(host), {world, driver} = game;
    focusTitleEntry(world, driver, SwarmTitleAction.HowToPlay);
    tapKey(game, Key.Enter);
    const shipped = screenOf(game).includes(KEY_QUIT_FROM_TITLE);
    assignSwarmControl(world, ControlDevice.Key, projectInputActionNames.pause, Key.P);
    driver.step(SETTLE_FRAMES);
    expect(shipped && screenOf(game).includes(REBOUND_QUIT_FROM_TITLE), `${host}: HOW TO PLAY names quitting, also with pause rebound`);
    resetSwarmControls(world);
    tapKey(game, Key.Enter);
    focusTitleEntry(world, driver, SwarmTitleAction.Play);
    await startRun(game);
    endRun(game);
    tapKey(game, Key.Z);
    const keys = screenOf(game).includes(KEY_QUIT_HINT);
    tapPad(game, GamepadButton.RightStick);
    expect(keys && screenOf(game).includes(PAD_QUIT_HINT), `${host}: game over names quitting for keys and pad`);
    tapPad(game, GamepadButton.East);
    const asked = screenOf(game).includes(ARMED_TEXT) && quitsOf(game) === NO_QUITS;
    driver.tapPad(GamepadButton.East);
    driver.step();
    expect(asked && quitsOf(game) === ONE_QUIT, `${host}: East at game over asks, and a second East quits`);
}

async function checkQuitGameButton(host: HostKind): Promise<void> {
    const game = await startQuittingGame(host), {world, driver} = game;
    await startRun(game);
    openPauseMenu(driver);
    expect(firstFrameWith(game, RESUME).includes(QUIT_GAME), `${host}: the pause menu has QUIT GAME from its first frame`);
    expect(choosePauseAction(world, driver, SwarmPauseAction.QuitGame) && quitsOf(game) === ONE_QUIT, `${host}: QUIT GAME quits`);
}

async function checkQuits(host: HostKind): Promise<void> {
    log(`--- ${host}: quitting works`);
    await checkQuitsOnTitle(host);
    await checkQuitTexts(host);
    await checkQuitGameButton(host);
}

async function checkTerminalFirstFrame(): Promise<void> {
    const game = await startGame(HostKind.Terminal);
    expect(firstFrameWith(game, SETTINGS).split(LINE_BREAK).some(row => row.trim().endsWith(QUIT)), "a terminal's title has QUIT from its first frame");
    game.world.stop();
}

async function main(): Promise<void> {
    await checkNeverQuits(HostKind.Browser);
    await checkNeverQuits(HostKind.Unknown);
    await checkBrowserDisarms();
    await checkDesktopReport();
    await checkQuits(HostKind.Desktop);
    await checkQuits(HostKind.Terminal);
    await checkTerminalFirstFrame();
    finishSwarmTest("swarm web quitting");
}

void main();

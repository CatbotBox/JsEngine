import {App, EntityQuery, NULL_ENTITY} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {MemoryPlatform, MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {GamepadButton, Key, PointerKind, TOUCH_CONTROLS_PAD} from "../../../src/engine/input";
import {NetworkClient, WebSocketClientTransport} from "../../../src/engine/network";
import {formatHudLines, NOT_IN_TREE, UiFocus, UiLayout, UiRect, UiText, UiTreeIndex} from "../../../src/engine/ui";
import {Children} from "../../../src/engine/translation";
import {MemoryPixelPresenter, PixelRenderSettings} from "../../../src/backends/pixels";
import {coveredScreenEdgesOf, NO_COVERED_SCREEN_EDGES, SCREEN_UNIT_HEIGHT_PER_WIDTH, ScreenSafeArea} from "../../../src/engine/rendering";
import {enabledMenuButtonOf} from "../../../src/engine/ui/gameMenu";
import type {PixelPresenterSize} from "../../../src/backends/pixels";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {BossKind, SwarmConfig, SwarmPhase, SwarmRunOptions} from "../../../demo/swarm/generated/resources";
import {SwarmEdgeFade, SwarmTitleAction, SwarmTitleButton, SwarmTitleLogo} from "../../../demo/swarm/scripts/ui/title/titleComponents";
import {titleMenuOf, TitlePanel} from "../../../demo/swarm/scripts/ui/title/titleMenu";
import {screenSpaceOf} from "../../../demo/swarm/scripts/ui/look/uiSpace";
import {addRun} from "../../../demo/swarm/scripts/progress/lifetimeStats";
import {swarmProgressOf, unlockOption, UnlockedOption} from "../../../demo/swarm/scripts/progress/progress";
import {TerminalScreen} from "../../support/terminalScreen";
import {startCellsDemo, startPixelsDemo, SWARM_PROJECT} from "../../support/demoProjects";
import {pendingWorkSettled} from "../../support/demoFrameHashScripts";
import {expect, finishSwarmTest, log} from "../../support/swarm/report";
import {hudOf, nodeText} from "../../support/swarm/hudNodes";
import {projectPlatform, SwarmDriver} from "../../support/swarm/driver";
import {unlockEverySwarmOption} from "../../support/swarm/progress";
import {settingsMenuOpen} from "../../support/swarm/pauseChecks";
import {chooseTitleDifficulty, focusTitleEntry, pressPointerAt, pressTitleEntry, quitToTitle} from "../../support/swarm/titleChecks";
import {HARD_DIFFICULTY, KEEP_LAST_FRAME, LINE_BREAK, NO_KEYS, RESTART_FRAMES, SETTLE_FRAMES, TERMINAL_SIZE} from "../../support/swarm/testConstants";

const SMALL_TERMINAL_SIZE = {columns: 80, rows: 24};
const COMPACT_LOGO = "S W A R M";
const SHORT_PHONE_SIZES: readonly PixelPresenterSize[] = [{widthPx: 568, heightPx: 320}, {widthPx: 667, heightPx: 320}];
const REFERENCE_PIXEL_SIZE: PixelPresenterSize = {widthPx: 640, heightPx: 384};
const NARROW_PHONE_SIZE: PixelPresenterSize = {widthPx: 320, heightPx: 568};
const LONG_PHONE_SIZE: PixelPresenterSize = {widthPx: 844, heightPx: 390};
const LONG_PHONE_COVERED_EDGES = {left: 59 / 844, top: 0, right: 44 / 844, bottom: 21 / 390};
const FADE_SCREEN_SHARE = 0.16;
const WHOLE_SCREEN = 1;
const BOTH_FADES = 2;
const NO_FADES = 0;
const SAME_PLACE_COLUMNS = 0.01;
const TITLE_PANEL_PRESSES: readonly SwarmTitleAction[] = [
    SwarmTitleAction.HowToPlay, SwarmTitleAction.HighScores, SwarmTitleAction.HighScores, SwarmTitleAction.Stats, SwarmTitleAction.Stats, SwarmTitleAction.Stats,
];
const MENU_WITHOUT_COOP: readonly string[] = ["PLAY", "HIGH SCORES", "STATS", "HOW TO PLAY", "SETTINGS", "QUIT"];
const MENU_WITH_COOP: readonly string[] = ["PLAY", "CO-OP", "HIGH SCORES", "STATS", "HOW TO PLAY", "SETTINGS", "QUIT"];
const SHIP_PICKER = "SHIP        <";
const SOLO_TABLE = "HIGH SCORES   SOLO";
const COOP_TABLE = "HIGH SCORES   CO-OP";
const STATS_PAGE = "STATS   page 1 of 3";
const MEDAL_PAGES: readonly string[] = ["page 2 of 3", "page 3 of 3"];
const EARNED_MEDAL = 0;
const FIRST_SHIP = 0;
const SECOND_SHIP = 1;
const LAST_SHIP = 2;
const NORMAL_DIFFICULTY = 0;
const EMPTY_SPACE_UNITS = 1;
const TO_START = " to start";
const NO_GAP_ROWS = 0;
const INSIDE_PANEL = 1;
const PANEL_BORDER = "│";
const PAD_ID = "touch controls";
const STANDARD_MAPPING = true;
const WITHOUT_NETWORKING = false;
const WITH_NETWORKING = true;

interface TitleRun {
    readonly world: DebugWorld;
    readonly driver: SwarmDriver;
    readonly platform: MemoryPlatform;
    readonly screen: TerminalScreen;
}

async function startTitle(size: {columns: number, rows: number}, networking: boolean): Promise<TitleRun> {
    const terminal = new MemoryTerminal(size);
    const screen = new TerminalScreen(size.columns, size.rows);
    const platform = projectPlatform();
    const world = new App({platform}).createDebugWorld();
    if (networking) world.resources.insert(new NetworkClient(new WebSocketClientTransport(WebSocket), platform.now));
    await startCellsDemo(world, new AnsiCellPresenter(terminal), SWARM_PROJECT);
    unlockEverySwarmOption(world);
    const driver = new SwarmDriver(world, () => {
        screen.write(terminal.text());
        terminal.clear();
    });
    driver.connectPad();
    driver.step(SETTLE_FRAMES);
    return {world, driver, platform, screen};
}

function focusedAction(world: DebugWorld): SwarmTitleAction | undefined {
    return enabledMenuButtonOf(world, world.resources.getOrCreate(UiFocus).focused, SwarmTitleButton)?.action;
}

function trimmedRows(screen: TerminalScreen): string[] {
    return screen.text().split(LINE_BREAK).map(row => row.trim());
}

function listsMenu(screen: TerminalScreen, labels: readonly string[]): boolean {
    const rows = trimmedRows(screen);
    return rows.some((_, first) => labels.every((label, index) => rows[first + index]?.includes(label) === true));
}

function tapKey(driver: SwarmDriver, key: Key): void {
    driver.tap(key);
    driver.step(SETTLE_FRAMES);
}

function connectTouchControls(driver: SwarmDriver): void {
    driver.input.enqueue({type: "gamepadConnected", pad: TOUCH_CONTROLS_PAD, id: PAD_ID, standardMapping: STANDARD_MAPPING});
    driver.step(SETTLE_FRAMES);
}

function tapPad(driver: SwarmDriver, button: GamepadButton): void {
    driver.tapPad(button);
    driver.step(SETTLE_FRAMES);
}

async function checkNavigation(): Promise<void> {
    log("--- Swarm title menu navigation");
    const {world, driver, screen} = await startTitle(TERMINAL_SIZE, WITHOUT_NETWORKING);
    const config = world.resources.get(SwarmConfig), hints = config.hud.hints, options = world.resources.get(SwarmRunOptions);
    const startPrompt = `${hints.start.keys} to start   ${hints.titleMenu.keys}`, selectPrompt = `${hints.select.keys} to select   ${hints.titleMenu.keys}`;
    expect(listsMenu(screen, MENU_WITHOUT_COOP) && !screen.text().includes("CO-OP"), `the title lists ${MENU_WITHOUT_COOP.join(", ")} one under another, and no CO-OP without networking`);
    expect(focusedAction(world) === SwarmTitleAction.Play && screen.text().includes(startPrompt), `PLAY starts focused, under the prompt "${startPrompt}"`);
    expect(!screen.text().includes(hints.move.keys) && screen.text().includes(SHIP_PICKER), `the key bindings (${hints.move.keys}) are off the main screen, which shows the ship and difficulty`);

    tapKey(driver, Key.Down);
    expect(focusedAction(world) === SwarmTitleAction.HighScores && screen.text().includes(selectPrompt), `Down moves to HIGH SCORES and the prompt reads "${selectPrompt}"`);
    tapKey(driver, Key.Up);
    tapKey(driver, Key.Up);
    expect(focusedAction(world) === SwarmTitleAction.Difficulty, "Up twice moves past PLAY to the difficulty row");
    tapKey(driver, Key.Up);
    expect(focusedAction(world) === SwarmTitleAction.Ship, "Up again reaches the ship row");
    tapKey(driver, Key.W);
    expect(focusedAction(world) === SwarmTitleAction.Quit, "W from the ship row wraps to QUIT");
    tapKey(driver, Key.S);
    expect(focusedAction(world) === SwarmTitleAction.Ship, "S from QUIT wraps to the ship row");

    tapKey(driver, Key.D);
    expect(options.ship === SECOND_SHIP && screen.text().includes(`< ${config.shipModels[SECOND_SHIP].name} >`), `D on the ship row selects the ${config.shipModels[SECOND_SHIP].name}`);
    tapKey(driver, Key.Down);
    tapKey(driver, Key.Right);
    expect(options.difficulty === HARD_DIFFICULTY && options.ship === SECOND_SHIP, `Right on the difficulty row selects ${config.difficulties[HARD_DIFFICULTY].name} and leaves the ship`);
    tapKey(driver, Key.Left);
    tapKey(driver, Key.Down);
    tapKey(driver, Key.A);
    expect(focusedAction(world) === SwarmTitleAction.Play && options.ship === FIRST_SHIP && options.difficulty === NORMAL_DIFFICULTY, "on PLAY, A still steps the ship back");

    pressTitleEntry(world, driver, SwarmTitleAction.Ship, PointerKind.Mouse);
    expect(options.ship === SECOND_SHIP && focusedAction(world) === SwarmTitleAction.Play, "clicking the ship row cycles the ship without taking the focus");
    pressTitleEntry(world, driver, SwarmTitleAction.Difficulty, PointerKind.Touch);
    expect(options.difficulty === HARD_DIFFICULTY && driver.state.phase === SwarmPhase.Title, "tapping the difficulty row cycles the difficulty and starts nothing");
    world.stop();
}

async function checkPanels(): Promise<void> {
    log("--- Swarm title HIGH SCORES and HOW TO PLAY");
    const {world, driver, screen} = await startTitle(TERMINAL_SIZE, WITHOUT_NETWORKING);
    const config = world.resources.get(SwarmConfig), hints = config.hud.hints, menu = titleMenuOf(world);
    const aboutLines = formatHudLines(config.hud.title.howToPlayLines, {augmentChoices: config.augments.choices, bossWaves: config.bosses.everyWaves});

    expect(focusTitleEntry(world, driver, SwarmTitleAction.HighScores), "Down reaches HIGH SCORES");
    tapKey(driver, Key.Enter);
    expect(menu.panel === TitlePanel.SoloScores && screen.text().includes(SOLO_TABLE) && !screen.text().includes(SHIP_PICKER) && listsMenu(screen, MENU_WITHOUT_COOP),
        "Enter on HIGH SCORES swaps the solo table in for the ship and difficulty and keeps the menu");
    tapKey(driver, Key.Space);
    expect(menu.panel === TitlePanel.CoopScores && screen.text().includes(COOP_TABLE), "pressing it again shows the co-op table, as H does");
    pressTitleEntry(world, driver, SwarmTitleAction.HighScores, PointerKind.Mouse);
    expect(menu.panel === TitlePanel.None && !screen.text().includes(COOP_TABLE) && screen.text().includes(SHIP_PICKER), "a third press, here a click, hides the table again");
    tapKey(driver, Key.H);
    expect(menu.panel === TitlePanel.SoloScores && screen.text().includes(SOLO_TABLE), "H still shows the same table");
    tapKey(driver, Key.H);
    tapKey(driver, Key.H);

    expect(focusTitleEntry(world, driver, SwarmTitleAction.HowToPlay), "Down reaches HOW TO PLAY");
    tapKey(driver, Key.Enter);
    const keyControls = [hints.move.keys, hints.fire.keys, hints.bomb.keys, hints.augmentKeys.keys, hints.menuKeys.keys, hints.pause.keys];
    expect(menu.panel === TitlePanel.HowToPlay && aboutLines.every(line => screen.text().includes(line)) && keyControls.every(keys => screen.text().includes(keys))
        && !screen.text().includes(SHIP_PICKER) && listsMenu(screen, MENU_WITHOUT_COOP),
        `HOW TO PLAY swaps in what the game is (${aboutLines.length} lines) and the key bindings (${keyControls.join(", ")})`);
    tapPad(driver, GamepadButton.RightStick);
    const padControls = [hints.move.pad, hints.fire.pad, hints.augmentKeys.pad, hints.menuKeys.pad];
    expect(padControls.every(pad => screen.text().includes(pad)) && !screen.text().includes(hints.augmentKeys.keys) && screen.text().includes(hints.titleMenu.pad),
        `after a pad press the panel names the pad's buttons (${padControls.join(", ")})`);
    connectTouchControls(driver);
    const touchControls = [hints.move.touch, hints.fire.touch, hints.augmentKeys.touch];
    expect(touchControls.every(touch => screen.text().includes(touch)) && screen.text().includes(hints.fireWithPointer.touch) && !screen.text().includes(hints.augmentKeys.pad),
        `with the touch controls the panel names what a touch player taps (${touchControls.join(", ")})`);
    tapKey(driver, Key.Z);
    expect(keyControls.every(keys => screen.text().includes(keys)), "a key press brings the key bindings back");
    tapPad(driver, GamepadButton.South);
    expect(menu.panel === TitlePanel.None && screen.text().includes(SHIP_PICKER) && driver.state.phase === SwarmPhase.Title, "the pad's South on the focused HOW TO PLAY closes the panel");
    world.stop();
}

async function checkStatsPanel(size: {columns: number, rows: number}, networking: boolean): Promise<void> {
    log(`--- Swarm title STATS at ${size.columns}x${size.rows}`);
    const {world, driver, screen} = await startTitle(size, networking);
    const config = world.resources.get(SwarmConfig), menu = titleMenuOf(world), progress = swarmProgressOf(world), panel = config.hud.statsPanel, medals = config.medals;
    const labels = networking ? MENU_WITH_COOP : MENU_WITHOUT_COOP, prompt = `${config.hud.hints.select.keys} to select`;
    unlockOption(world, UnlockedOption.Medal, medals[EARNED_MEDAL].name);
    addRun(progress.stats, {ship: config.shipModels[FIRST_SHIP].name, earnsMedals: true, wave: 12, kills: 1234, bestCombo: 87, playTimeMs: 3_900_000, bossesDefeated: new Map([[BossKind.HiveQueen, 2]])});
    expect(focusTitleEntry(world, driver, SwarmTitleAction.Stats), "Down reaches STATS after HIGH SCORES");
    tapKey(driver, Key.Enter);
    const shown = ["1234", "87", "HIVE QUEEN 2", "JUGGERNAUT 0", "TWIN LANCERS 0", "1h 05m", STATS_PAGE, prompt, ...panel.rows.map(row => row.label)];
    expect(menu.panel === TitlePanel.Stats && shown.every(text => screen.text().includes(text)) && !screen.text().includes(SHIP_PICKER) && listsMenu(screen, labels),
        `Enter on STATS swaps the lifetime stats in for the ship and difficulty (${shown.filter(text => !screen.text().includes(text)).join(", ") || "all shown"})`);
    const seen: string[] = [];
    for (const page of MEDAL_PAGES) {
        tapKey(driver, Key.Enter);
        expect(screen.text().includes(page) && screen.text().includes(`MEDALS 1/${medals.length}`) && screen.text().includes(prompt) && listsMenu(screen, labels), `pressing it again turns to ${page}, with the whole menu and prompt`);
        seen.push(...trimmedRows(screen).map(row => row.split(PANEL_BORDER)[INSIDE_PANEL]?.trim() ?? row));
    }
    const rowOf = (name: string): string => seen.find(row => row.includes(`] ${name}`)) ?? "";
    expect(medals.every((medal, index) => rowOf(medal.name).startsWith(index === EARNED_MEDAL ? panel.earnedMarker : panel.unearnedMarker) && rowOf(medal.name).endsWith(medal.unlock.hint)),
        `the ${medals.length} medals are listed with their goals, the earned one marked ${panel.earnedMarker} and the rest ${panel.unearnedMarker}`);
    tapKey(driver, Key.Enter);
    expect(menu.panel === TitlePanel.None && screen.text().includes(SHIP_PICKER), "after the last page it closes");
    pressTitleEntry(world, driver, SwarmTitleAction.Stats, PointerKind.Touch);
    tapKey(driver, Key.H);
    expect(menu.panel === TitlePanel.SoloScores && screen.text().includes(SOLO_TABLE), "a tap opens it and H moves on to the high scores");
    world.stop();
}

async function checkPlay(): Promise<void> {
    log("--- Swarm title PLAY");
    const {world, driver} = await startTitle(TERMINAL_SIZE, WITHOUT_NETWORKING);
    const config = world.resources.get(SwarmConfig), state = driver.state, options = world.resources.get(SwarmRunOptions);
    tapKey(driver, Key.Left);
    chooseTitleDifficulty(world, driver, HARD_DIFFICULTY);
    expect(options.ship === LAST_SHIP && options.difficulty === HARD_DIFFICULTY && focusedAction(world) === SwarmTitleAction.Play,
        `the ${config.shipModels[LAST_SHIP].name} on ${config.difficulties[HARD_DIFFICULTY].name} is chosen and PLAY focused`);
    pressTitleEntry(world, driver, SwarmTitleAction.Play, PointerKind.Mouse);
    await pendingWorkSettled();
    driver.runUntil(() => state.phase === SwarmPhase.Playing, () => driver.hold(NO_KEYS));
    expect(state.phase === SwarmPhase.Playing && state.difficulty === HARD_DIFFICULTY && driver.ship().model === LAST_SHIP,
        `clicking PLAY starts a run with the chosen ship and difficulty (${state.difficulty}, ship ${driver.ship().model})`);
    expect(await quitToTitle(world, driver) && focusedAction(world) === SwarmTitleAction.Play, "back on the title PLAY is focused again");

    expect(focusTitleEntry(world, driver, SwarmTitleAction.Quit), "Down reaches QUIT");
    tapPad(driver, GamepadButton.Start);
    await pendingWorkSettled();
    driver.step(RESTART_FRAMES);
    expect(state.phase === SwarmPhase.Playing, "the pad's Start starts a run wherever the focus is");
    expect(await quitToTitle(world, driver), "and QUIT TO TITLE returns to the title");

    expect(focusTitleEntry(world, driver, SwarmTitleAction.Settings), "Down reaches SETTINGS");
    pressPointerAt(world, driver, EMPTY_SPACE_UNITS, EMPTY_SPACE_UNITS, PointerKind.Touch);
    await pendingWorkSettled();
    driver.step(RESTART_FRAMES);
    expect(state.phase === SwarmPhase.Title && !settingsMenuOpen(world) && focusedAction(world) === SwarmTitleAction.Settings, "a tap on empty space starts no run and does not press the focused SETTINGS");
    world.stop();
}

async function checkSettingsAndQuit(): Promise<void> {
    log("--- Swarm title SETTINGS and QUIT");
    const {world, driver, platform} = await startTitle(TERMINAL_SIZE, WITHOUT_NETWORKING);
    expect(focusTitleEntry(world, driver, SwarmTitleAction.Settings), "Down reaches SETTINGS");
    tapKey(driver, Key.Enter);
    expect(settingsMenuOpen(world), "Enter on SETTINGS opens the settings menu");
    tapKey(driver, Key.Escape);
    driver.step(SETTLE_FRAMES);
    expect(!settingsMenuOpen(world) && focusedAction(world) === SwarmTitleAction.Settings && platform.quitCount === 0, "closing it returns the focus to SETTINGS");
    tapPad(driver, GamepadButton.South);
    expect(settingsMenuOpen(world), "the pad's South on SETTINGS opens it too");
    tapPad(driver, GamepadButton.East);
    expect(focusTitleEntry(world, driver, SwarmTitleAction.Quit), "Down reaches QUIT");
    tapKey(driver, Key.Enter);
    driver.step();
    expect(platform.quitCount === 1, "Enter on QUIT quits the game");
    world.stop();
}

async function checkSmallTerminal(): Promise<void> {
    log("--- Swarm title menu at 80x24 with co-op");
    const {world, driver, screen} = await startTitle(SMALL_TERMINAL_SIZE, WITH_NETWORKING);
    const config = world.resources.get(SwarmConfig), hints = config.hud.hints;
    expect(listsMenu(screen, MENU_WITH_COOP), `with networking the menu lists ${MENU_WITH_COOP.join(", ")}`);
    expect(screen.text().includes(SHIP_PICKER) && screen.text().includes(`${hints.start.keys} to start`), "the ship and difficulty and the start prompt fit 80x24");
    for (const {name, description} of config.difficulties) {
        const shownWords = trimmedRows(screen).map(row => row.split(PANEL_BORDER)[INSIDE_PANEL] ?? "").join(" ");
        expect(screen.text().includes(`< ${name} >`) && description.split(" ").every(word => shownWords.includes(word)) && listsMenu(screen, MENU_WITH_COOP) && screen.text().includes(TO_START),
            `${name} shows "${description}" in full, with the whole menu and the start prompt`);
        pressTitleEntry(world, driver, SwarmTitleAction.Difficulty, PointerKind.Touch);
    }
    expect(focusTitleEntry(world, driver, SwarmTitleAction.HowToPlay), "Down reaches HOW TO PLAY past CO-OP");
    tapKey(driver, Key.Enter);
    const rows = trimmedRows(screen), aboutLines = formatHudLines(config.hud.title.howToPlayLines, {augmentChoices: config.augments.choices, bossWaves: config.bosses.everyWaves});
    const shown = [...aboutLines, hints.move.keys, hints.pause.keys, ...MENU_WITH_COOP, `${hints.select.keys} to select`];
    expect(shown.every(text => rows.some(row => row.includes(text))), `HOW TO PLAY with the whole menu and prompt fits 80x24 (${rows.filter(row => row !== "").length} rows used)`);
    expect(rows.includes(COMPACT_LOGO), "and keeps the logo");
    expect(focusTitleEntry(world, driver, SwarmTitleAction.Coop), "CO-OP takes the focus like the other entries");
    world.stop();
}

interface PixelTitleRun {
    readonly world: DebugWorld;
    readonly driver: SwarmDriver;
    readonly size: PixelPresenterSize;
}

async function startPixelTitle(size: PixelPresenterSize, networking: boolean): Promise<PixelTitleRun> {
    const presenter = new MemoryPixelPresenter(size), platform = projectPlatform(), world = new App({platform}).createDebugWorld();
    if (networking) world.resources.insert(new NetworkClient(new WebSocketClientTransport(WebSocket), platform.now));
    await startPixelsDemo(world, presenter, SWARM_PROJECT);
    const driver = new SwarmDriver(world, () => {
        presenter.frames.splice(0, presenter.frames.length - KEEP_LAST_FRAME);
    });
    driver.step(SETTLE_FRAMES);
    return {world, driver, size};
}

function titleTextsOffScreen(run: PixelTitleRun): string[] {
    const {world, size} = run, tree = world.resources.get(UiTreeIndex), entities = world.entityManager, clipped: string[] = [];
    for (let node = 0; node < tree.entities.length; node++) {
        const entity = tree.entities[node], text = entities.getComponent<UiText>(entity, UiText)?.text ?? "", rect = entities.getComponent<UiRect>(entity, UiRect);
        if (text === "" || rect === undefined) continue;
        const widthPx = world.resources.get(PixelRenderSettings).pixelsPerScreenUnitX * tree.scaleOf(node), heightPx = widthPx * SCREEN_UNIT_HEIGHT_PER_WIDTH;
        const inside = rect.x >= 0 && rect.y >= 0 && (rect.x + rect.width) * widthPx <= size.widthPx && (rect.y + rect.height) * heightPx <= size.heightPx;
        if (!inside) clipped.push(text);
    }
    return clipped;
}

function logoShown(world: DebugWorld): boolean {
    const query = new EntityQuery(world, [SwarmTitleLogo]), shown = query.hasEntity();
    query.dispose();
    return shown;
}

function bannerText(world: DebugWorld): string {
    const hud = hudOf(world);
    if (hud === undefined) return "";
    const columns = world.entityManager.getComponent<Children>(hud.bannerTable, Children)?.children ?? [];
    return [hud.bannerTitle, hud.bannerBody, ...columns, hud.bannerNote].map(node => nodeText(world, node)).join(LINE_BREAK);
}

function bannerGapRows(world: DebugWorld): number {
    const hud = hudOf(world);
    return hud === undefined ? NO_GAP_ROWS : world.entityManager.getComponent<UiLayout>(hud.banner, UiLayout)?.gap ?? NO_GAP_ROWS;
}

async function checkShortPhone(size: PixelPresenterSize, networking: boolean): Promise<void> {
    log(`--- Swarm title panels at ${size.widthPx}x${size.heightPx} by touch${networking ? " with co-op" : ""}`);
    const run = await startPixelTitle(size, networking), {world, driver} = run, config = world.resources.get(SwarmConfig), menu = titleMenuOf(world);
    connectTouchControls(driver);
    const rowsOff = (panel: string) => `${panel} is on screen whole (${titleTextsOffScreen(run).join(" | ") || "nothing cut off"})`;
    expect(titleTextsOffScreen(run).length === 0 && logoShown(world), rowsOff("the main menu"));
    for (const action of TITLE_PANEL_PRESSES) {
        pressTitleEntry(world, driver, action, PointerKind.Touch);
        expect(menu.panel !== TitlePanel.None && titleTextsOffScreen(run).length === 0, rowsOff(`${menu.panel}${menu.panel === TitlePanel.Stats ? ` page ${menu.statsPage}` : ""}`));
        if (action !== SwarmTitleAction.HowToPlay) continue;
        const about = formatHudLines(config.hud.title.howToPlayLines, {augmentChoices: config.augments.choices, bossWaves: config.bosses.everyWaves});
        const expected = [...about, config.hud.hints.move.touch, config.hud.hints.fire.touch, config.hud.hints.augmentKeys.touch, config.hud.hints.pause.touch];
        expect(expected.every(text => bannerText(world).includes(text)), "HOW TO PLAY keeps every line");
        pressTitleEntry(world, driver, action, PointerKind.Touch);
        expect(menu.panel === TitlePanel.None && logoShown(world) && driver.state.phase === SwarmPhase.Title, "a second tap on HOW TO PLAY closes it, with the logo shown");
    }
    pressTitleEntry(world, driver, SwarmTitleAction.Settings, PointerKind.Touch);
    expect(settingsMenuOpen(world), "SETTINGS opens by touch from the last panel");
    world.stop();
}

async function checkDifficultyRowsFit(size: PixelPresenterSize): Promise<void> {
    log(`--- Swarm difficulty descriptions at ${size.widthPx}x${size.heightPx}`);
    const run = await startPixelTitle(size, WITH_NETWORKING), {world, driver} = run, options = world.resources.get(SwarmRunOptions);
    unlockEverySwarmOption(world);
    for (const [index, {name}] of world.resources.get(SwarmConfig).difficulties.entries()) {
        expect(options.difficulty === index && titleTextsOffScreen(run).length === 0, `${name} is on screen whole (${titleTextsOffScreen(run).join(" | ") || "nothing cut off"})`);
        pressTitleEntry(world, driver, SwarmTitleAction.Difficulty, PointerKind.Touch);
    }
    world.stop();
}

async function checkRoomyPanel(): Promise<void> {
    log("--- Swarm HOW TO PLAY at 640x384");
    const {world, driver} = await startPixelTitle(REFERENCE_PIXEL_SIZE, WITH_NETWORKING);
    pressTitleEntry(world, driver, SwarmTitleAction.HowToPlay, PointerKind.Mouse);
    expect(logoShown(world) && bannerGapRows(world) > NO_GAP_ROWS, "with room, the panel keeps the logo and a gap between its blocks");
    world.stop();
}

interface ShownFade {
    readonly start: number;
    readonly end: number;
    readonly top: number;
    readonly rows: number;
    readonly behindHud: boolean;
}

function shownFades(world: DebugWorld): ShownFade[] {
    const tree = world.resources.get(UiTreeIndex), hud = tree.indexOf(hudOf(world)?.hud ?? NULL_ENTITY), fades: ShownFade[] = [], query = new EntityQuery(world, [SwarmEdgeFade, UiRect]);
    query.stream({read: {rect: UiRect}}, {includeEntity: true}).forEach(({entity, rect}) => {
        const node = tree.indexOf(entity);
        if (node !== NOT_IN_TREE) fades.push({start: rect.x, end: rect.x + rect.width, top: rect.y, rows: rect.height, behindHud: node < hud});
    });
    query.dispose();
    return fades.sort((left, right) => left.start - right.start);
}

function fadesReachMenu(world: DebugWorld): boolean {
    const {columns, rows} = screenSpaceOf(world), {left, right} = coveredScreenEdgesOf(world), fadeColumns = columns * (WHOLE_SCREEN - left - right) * FADE_SCREEN_SHARE, fades = shownFades(world);
    const wanted = [[0, columns * left + fadeColumns], [columns * (WHOLE_SCREEN - right) - fadeColumns, columns]];
    return fades.length === BOTH_FADES && fades.every(({start, end, top, rows: height, behindHud}, side) => behindHud && top === 0
        && Math.abs(height - rows) < SAME_PLACE_COLUMNS && Math.abs(start - wanted[side][0]) < SAME_PLACE_COLUMNS && Math.abs(end - wanted[side][1]) < SAME_PLACE_COLUMNS);
}

async function checkEdgeFades(): Promise<void> {
    log("--- Swarm title fades beside the touch sticks");
    const {world, driver} = await startPixelTitle(LONG_PHONE_SIZE, WITHOUT_NETWORKING), safeArea = world.resources.getOrCreate(ScreenSafeArea);
    const fadesAfter = (change: () => void) => {
        change();
        driver.step();
        return shownFades(world).length;
    };
    const touch = () => driver.input.enqueue({type: "gamepadConnected", pad: TOUCH_CONTROLS_PAD, id: PAD_ID, standardMapping: STANDARD_MAPPING}), key = () => driver.tap(Key.Z), toggleHud = () => driver.tap(Key.Tab);
    expect(shownFades(world).length === NO_FADES && fadesAfter(touch) === BOTH_FADES && fadesReachMenu(world), "a touch brings both, from the edges of the screen to the menu and behind it");
    expect(fadesAfter(key) === NO_FADES && fadesAfter(touch) === BOTH_FADES, "a key press takes both away at once");
    const followHud = () => {
        toggleHud();
        touch();
        const hudShown = () => world.resources.get(UiTreeIndex).indexOf(hudOf(world)?.hud ?? NULL_ENTITY) !== NOT_IN_TREE;
        const followed = Array.from({length: SETTLE_FRAMES}, () => fadesAfter(touch) === (hudShown() ? BOTH_FADES : NO_FADES));
        return followed.every(Boolean) ? shownFades(world).length : undefined;
    };
    expect(followHud() === NO_FADES, "they go away in the same frame as the HUD, and stay away by touch");
    expect(followHud() === BOTH_FADES, "and come back with it");
    pressTitleEntry(world, driver, SwarmTitleAction.Settings, PointerKind.Touch);
    expect(settingsMenuOpen(world) && shownFades(world).length === BOTH_FADES, "they stay beside the settings");
    tapKey(driver, Key.Escape);
    safeArea.cover(LONG_PHONE_COVERED_EDGES);
    driver.step(SETTLE_FRAMES);
    touch();
    driver.step(SETTLE_FRAMES);
    expect(fadesReachMenu(world), "on a screen with covered edges they start at its very edges and reach as far into the uncovered part");
    safeArea.cover(NO_COVERED_SCREEN_EDGES);
    driver.step(SETTLE_FRAMES);
    expect(fadesReachMenu(world), "and shrink back once nothing is covered");
    pressTitleEntry(world, driver, SwarmTitleAction.Play, PointerKind.Touch);
    await pendingWorkSettled();
    driver.step(RESTART_FRAMES);
    touch();
    driver.step(SETTLE_FRAMES);
    expect(shownFades(world).length === NO_FADES, "a game shows neither");
    expect(await quitToTitle(world, driver) && fadesAfter(touch) === BOTH_FADES, "the title brings them back");
    world.stop();
    const upright = await startPixelTitle(NARROW_PHONE_SIZE, WITHOUT_NETWORKING);
    connectTouchControls(upright.driver);
    expect(shownFades(upright.world).length === NO_FADES, "an upright phone shows neither");
    upright.world.stop();
}

async function main(): Promise<void> {
    await checkNavigation();
    await checkPanels();
    await checkStatsPanel(TERMINAL_SIZE, WITHOUT_NETWORKING);
    await checkStatsPanel(SMALL_TERMINAL_SIZE, WITH_NETWORKING);
    await checkPlay();
    await checkSettingsAndQuit();
    await checkSmallTerminal();
    for (const size of SHORT_PHONE_SIZES) {
        await checkShortPhone(size, WITHOUT_NETWORKING);
        await checkShortPhone(size, WITH_NETWORKING);
    }
    for (const size of [REFERENCE_PIXEL_SIZE, NARROW_PHONE_SIZE]) await checkDifficultyRowsFit(size);
    await checkRoomyPanel();
    await checkEdgeFades();
    finishSwarmTest("swarm title menu");
}

void main();

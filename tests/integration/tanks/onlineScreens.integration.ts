import type {DebugWorld} from "../../../src/engine/core";
import {GamepadButton, Key, PointerKind} from "../../../src/engine/input";
import {leaderboardSettingsOf, leaderboardsOf} from "../../../src/engine/leaderboards";
import {json, NOT_FOUND, pageOf, row, text, unreachable} from "../../../src/engine/leaderboards/leaderboardTestRig";
import type {ScriptedSite} from "../../../src/engine/leaderboards/leaderboardTestRig";
import {isNameMenuOpen} from "../../../src/engine/leaderboards/menu";
import {TextColor} from "../../../src/engine/rendering";
import {UiText} from "../../../src/engine/ui";
import type {PixelPresenterSize} from "../../../src/backends/pixels";
import {ServerMode, TanksPhase, TanksRun, TanksState} from "../../../demo/tanks/generated/config";
import {NetworkClient} from "../../../src/engine/network";
import {MemoryNetwork} from "../../../src/engine/testing/memoryNetwork";
import {RecordTable, tanksProgressOf} from "../../../demo/tanks/scripts/progress/progress";
import {TanksMenuAction} from "../../../demo/tanks/scripts/ui/menu/menuComponents";
import {titleMenuOf} from "../../../demo/tanks/scripts/ui/title/titleMenu";
import {expect, finishTest, log, recordConsole} from "../../support/integrationReport";
import {isInUiTree, PLAYER_NAME, shownEntities, shownTexts, siteThatKeepsScores} from "../../support/onlineScores";
import {menuButtonOf} from "../../support/tanks/menuPointer";
import {KILLS, MAX_WAIT_FRAMES, startTanks, TERMINAL_LAYOUT} from "../../support/tanks/onlineTanks";
import type {TanksGame, TanksStart} from "../../support/tanks/onlineTanks";
import {startTanksServer} from "../../support/tanks/tanksServer";
import {holdTouchStick, PHONE_SCREENS, releaseTouchStick} from "../../support/phoneScreens";
import type {PhoneScreen} from "../../support/phoneScreens";
import {cutTexts, fitsScreen, overflowText, panelArea, panelShown, partsOutside, problemsBesideCoveredEdges, uncoveredArea} from "../../support/uiPanels";
import type {ScreenUnits} from "../../support/uiPanels";
import {centerOf, pressPointer, releasePointer, wrongButtonsUnderFinger} from "../../support/uiPointer";

const NETWORK_SEED = 20261228;
const NETWORK_CONDITIONS = {oneWayLatencyMs: 20, jitterMs: 0, lossFraction: 0, retransmitDelayMs: 0};
const FRAME_MS = 1000 / 60;
const NO_NAME = "";
const NOTHING_SHOWN = 0;
const FIRST = 0;
const ONE = 1;
const TWO = 2;
const TEN_ROWS = 10;
const OWN_PLACE = 34;
const PLAYER_COUNT = 1234;
const RUN_SCORE = 4321;
const LOWER_SCORE = 1200;
const NO_POINTS = 0;
const TOP_SCORE = 20000000;
const LOWEST_SCORE = 900;
const CAMPAIGN_DETAILS = {stage: 3, kills: KILLS};
const MOST_CAMPAIGN = {stage: 8, kills: 12000};
const MOST_SURVIVAL = {wave: 1000, kills: 16000};
const REST_FRAMES = 15;
const HEIGHT_DIGITS = 3;
const JUST_ABOVE = 0.4;
const RECORDS_PANEL = "recordsPanel";
const RESULTS_PANEL = "resultsPanel";
const NAME_PANEL = "nameMenuPanel";
const RESULT_LINE = "resultsOnline";
const RESULT_BUTTON = "resultsEnterName";
const MESSAGE = "onlineMessageStatus";
const UNSENT = "onlineMessageUnsent";
const NOTE = "recordsNote";
const DEVICE_COLUMN = "recordsScore";
const ROW_NAMES = "onlineRecordName";
const HEADS = "#  NAME  SCORE  STAGE  KILLS";
const LONG_NAME = "WWWWWWWWWWWW";
const OWN_LONG_NAME = "MWMWMWMWMWMW";
const PLATES: readonly string[] = ["plate", "focusPlate"];
const PLATE_RIM: ScreenUnits = {columns: 1, rows: 1};
const FRAME_TOLERANCE_UNITS = 0.01;
const NO_PROBLEMS = "";
const NO_RIM: ScreenUnits = {columns: 0, rows: 0};
const NAMES = [LONG_NAME, "Zoë", "Björn", "Åsa", "Ñandú", "Łukasz", "O'Neil-_.", "Lou", "Ola", "Kit"];
const BEST_TEN = NAMES.map((name, index) => row(index + ONE, name, index === FIRST ? TOP_SCORE / TEN_ROWS : LOWEST_SCORE * (TEN_ROWS - index), index === FIRST ? MOST_CAMPAIGN : CAMPAIGN_DETAILS));
const BEST_SURVIVORS = NAMES.map((name, index) => row(index + ONE, name, TOP_SCORE - index, MOST_SURVIVAL));
const LAST_SURVIVOR = row(PLAYER_COUNT * TEN_ROWS, OWN_LONG_NAME, TOP_SCORE - TEN_ROWS, MOST_SURVIVAL);
const OFFLINE_ACTIONS = [TanksMenuAction.CloseRecords, TanksMenuAction.Stats, TanksMenuAction.RecordsTable, TanksMenuAction.ResetProgress];

const WINDOWS: readonly (readonly [label: string, size: PixelPresenterSize])[] = [
    ["1280x720", {widthPx: 1280, heightPx: 720}], ["1920x1080", {widthPx: 1920, heightPx: 1080}], ["a phone at 844x390", {widthPx: 1688, heightPx: 780}],
];

recordConsole();

function shown(world: DebugWorld, name: string): string {
    return shownTexts(world, name).join();
}

function rows(world: DebugWorld): readonly string[] {
    const columns = ["Place", "Name", "Score", "Reached", "Kills"].map(column => shownTexts(world, `onlineRecord${column}`));
    return columns[0].map((_, index) => columns.map(texts => texts[index]).join("  "));
}

function listRequests({lines}: ScriptedSite): readonly string[] {
    return lines.filter(line => line.startsWith("GET") && line.split("/scores/").length === TWO).map(line => line.split("/scores/")[ONE].split("?")[FIRST]);
}

async function rest(game: TanksGame): Promise<void> {
    await game.driver.step(REST_FRAMES);
    await game.settle();
}

async function openRecords(start: TanksStart): Promise<TanksGame> {
    const game = await startTanks(start);
    expect(await game.choose(TanksMenuAction.Records) && panelShown(game.world, RECORDS_PANEL), "RECORDS opens the records");
    return game;
}

async function openOnlineRecords(site: ScriptedSite, start: TanksStart = {}): Promise<TanksGame> {
    const game = await openRecords({...start, site});
    expect(await game.choose(TanksMenuAction.ShowOnlineRecords), "the ONLINE tab can be chosen");
    return game;
}

async function reachableWithDown(game: TanksGame): Promise<ReadonlySet<TanksMenuAction | undefined>> {
    const reached = new Set<TanksMenuAction | undefined>();
    for (let step = 0; step < Object.keys(TanksMenuAction).length; step++) {
        await game.press(Key.Down);
        reached.add(game.driver.focusedAction());
    }
    return reached;
}

async function checkNothingOffered(label: string, site: ScriptedSite | undefined): Promise<void> {
    log(`--- with ${label} the records and the results stay as they were`);
    const game = await openRecords({site, playerName: NO_NAME}), {world} = game;
    const reached = await reachableWithDown(game);
    expect(reached.size === OFFLINE_ACTIONS.length && OFFLINE_ACTIONS.every(action => reached.has(action)), `only the usual buttons can be reached (${[...reached].join(", ")})`);
    expect(shownEntities(world, "recordsTabs").length === NOTHING_SHOWN && shownEntities(world, "onlineRecord").length === NOTHING_SHOWN, "there are no tabs and no online rows");
    await game.press(Key.Escape);
    expect(await game.play(TanksRun.Campaign) && await game.lose(RUN_SCORE), "a run ends");
    const onResults = await reachableWithDown(game);
    expect(shown(world, RESULT_LINE) === NO_NAME && onResults.size === TWO && !onResults.has(TanksMenuAction.EnterName), `the results have no online line and two buttons (${[...onResults].join(", ")})`);
    world.stop();
}

async function checkTabs(): Promise<void> {
    log("--- the records open on this device, and ONLINE lists the best ten and the own row");
    const site = siteThatKeepsScores();
    site.list = json(pageOf(NOTHING_SHOWN, []));
    const game = await openRecords({site}), {world, driver} = game, settings = leaderboardSettingsOf(world), heights = new Set<string>();
    const noteHeight = (): void => {
        heights.add(panelArea(world, RECORDS_PANEL).height.toFixed(HEIGHT_DIGITS));
    };
    expect(shown(world, "recordsDeviceTab").trim() === "THIS DEVICE" && shown(world, "recordsOnlineTab").trim() === "ONLINE", "two tabs stand under the title");
    expect(shownEntities(world, DEVICE_COLUMN).length === ONE && listRequests(site).length === NOTHING_SHOWN && driver.focusedAction() === TanksMenuAction.CloseRecords, "this device shows first, BACK has the focus, and the site is not asked for a list");
    noteHeight();
    await game.press(Key.Up);
    expect(driver.focusedAction() === TanksMenuAction.ShowOnlineRecords, "Up from BACK reaches ONLINE");
    await game.press(Key.Enter);
    noteHeight();
    expect(shown(world, MESSAGE) === settings.noScores && rows(world).length === NOTHING_SHOWN && shownEntities(world, DEVICE_COLUMN).length === NOTHING_SHOWN && shown(world, NOTE) === NO_NAME, "an empty list says so in the middle, without column heads");
    expect(driver.focusedAction() === TanksMenuAction.ShowOnlineRecords && listRequests(site).join() === "campaign/NORMAL", "the tab keeps the focus and asked for its list once");
    expect(isInUiTree(world, menuButtonOf(world, TanksMenuAction.EnterName)) && shownEntities(world, "recordsReset").length === NOTHING_SHOWN, "the name button stands where RESET PROGRESS was");

    site.list = json(pageOf(TEN_ROWS, BEST_TEN.map(best => best.name === "Kit" ? {...best, name: "Ada"} : best)));
    await game.press(Key.Right);
    await rest(game);
    noteHeight();
    expect(rows(world)[FIRST] === HEADS && rows(world).length === ONE + TEN_ROWS && rows(world)[ONE] === `1.  ${LONG_NAME}  2000000  8/8  12000`, `ten rows stand under the heads (${rows(world).slice(FIRST, TWO).join(" | ")})`);
    const {highlightRgb} = driver.config.records, colors = shownEntities(world, ROW_NAMES).map(entity => world.entityManager.getComponent<UiText>(entity, UiText)?.foreground);
    expect(colors.filter(color => color === TextColor.packedRgb(highlightRgb)).length === ONE && colors.at(-ONE) === TextColor.packedRgb(highlightRgb), "only the own row is gold, however the site writes the name");
    expect(shownEntities(world, "onlineRecordGap").length === NOTHING_SHOWN, "inside the ten it has no gap");

    site.list = json(pageOf(PLAYER_COUNT, BEST_TEN, row(OWN_PLACE, "ADA", LOWEST_SCORE, CAMPAIGN_DETAILS)));
    await game.press(Key.Right);
    await rest(game);
    noteHeight();
    expect(rows(world).length === ONE + TEN_ROWS + ONE && rows(world).at(-ONE) === `34.  ADA  900  3/8  12` && shownEntities(world, "onlineRecordGap").length === ONE, `the own row follows the ten after a gap (${rows(world).at(-ONE)})`);
    expect(driver.screenText().includes("Łukasz") && driver.screenText().includes("34."), "the terminal draws the names and the own row");

    site.list = unreachable;
    await game.press(Key.Left);
    await rest(game);
    noteHeight();
    expect(rows(world).length === ONE + TEN_ROWS && shown(world, NOTE) === settings.unreachable && shown(world, MESSAGE) === NO_NAME, "rows seen before stay when the site is away, with a line under them");
    await game.choose(TanksMenuAction.ShowDeviceRecords);
    noteHeight();
    expect(shownEntities(world, DEVICE_COLUMN).length === ONE && shownEntities(world, "recordsReset").length === ONE && rows(world).length === NOTHING_SHOWN && shown(world, NOTE) !== settings.unreachable, "THIS DEVICE brings its own list, note and button back");
    expect(heights.size === ONE, `the panel keeps its height in both tabs (${[...heights].join(", ")})`);
    await game.choose(TanksMenuAction.ShowOnlineRecords);
    await game.press(Key.Escape);
    await game.choose(TanksMenuAction.Records);
    expect(shownEntities(world, DEVICE_COLUMN).length === ONE, "opened again, the records start on this device");
    world.stop();
}

async function checkTables(): Promise<void> {
    log("--- the table button and a locked difficulty in ONLINE");
    const site = siteThatKeepsScores(), game = await openRecords({site}), {world, driver} = game;
    await game.choose(TanksMenuAction.RecordsTable);
    expect(titleMenuOf(world).recordTable === RecordTable.Coop, "this device shows the co-op table");
    await game.choose(TanksMenuAction.ShowOnlineRecords);
    expect(listRequests(site).at(-ONE) === "campaign/NORMAL" && shown(world, "recordsDifficulty") === "< NORMAL >", "ONLINE shows the solo list of the same mode");
    expect(shownTexts(world, "recordsTable").some(label => label.trim() === "SURVIVAL"), "its button leads to survival");
    await game.choose(TanksMenuAction.ShowDeviceRecords);
    expect(titleMenuOf(world).recordTable === RecordTable.Coop && shown(world, "recordsDifficulty").startsWith("CO-OP"), "THIS DEVICE goes back to the co-op table");
    await game.choose(TanksMenuAction.ShowOnlineRecords);
    site.list = json(pageOf(TEN_ROWS, BEST_SURVIVORS));
    await game.choose(TanksMenuAction.RecordsTable);
    await rest(game);
    expect(listRequests(site).at(-ONE) === "survival/NORMAL" && rows(world)[FIRST].split("  ").at(-TWO) === "WAVE" && rows(world)[ONE].split("  ").at(-TWO) === String(MOST_SURVIVAL.wave), "survival has a WAVE column");
    await game.choose(TanksMenuAction.RecordsTable);
    await rest(game);
    expect(listRequests(site).at(-ONE) === "campaign/NORMAL", "the button goes back to the campaign");

    const before = listRequests(site).length;
    site.list = json(pageOf(NOTHING_SHOWN, []));
    driver.tap(Key.Right);
    await driver.step();
    driver.tap(Key.Right);
    await driver.step();
    expect(shown(world, MESSAGE) === leaderboardSettingsOf(world).loading && listRequests(site).length === before, "turning on asks for nothing yet");
    await rest(game);
    const locked = driver.config.difficulties[titleMenuOf(world).difficulty];
    expect(listRequests(site).slice(before).join() === `campaign/${locked.name}`, `quick turning asks only for the list it rests on (${listRequests(site).slice(before).join()})`);
    expect(shown(world, MESSAGE) === leaderboardSettingsOf(world).noScores && shown(world, NOTE) === NO_NAME, `${locked.name} is locked, and its list still says how it is`);
    world.stop();
}

async function checkUnsent(): Promise<void> {
    log("--- a score that waits is named in the list");
    const site = siteThatKeepsScores();
    site.list = unreachable;
    site.post = unreachable;
    const game = await openRecords({site}), {world} = game, settings = leaderboardSettingsOf(world), waiting = `${settings.notSent}: ${RUN_SCORE}`;
    leaderboardsOf(world).submit({group: "campaign", board: "NORMAL"}, RUN_SCORE, CAMPAIGN_DETAILS);
    await game.choose(TanksMenuAction.ShowOnlineRecords);
    expect(shown(world, MESSAGE) === settings.unreachable && shown(world, UNSENT) === waiting && shown(world, NOTE) === NO_NAME, `a list never seen says in the middle that the site is away and what waits (${shown(world, UNSENT)})`);
    site.list = json(pageOf(TEN_ROWS, BEST_TEN));
    await game.press(Key.Right);
    await rest(game);
    site.list = unreachable;
    await game.press(Key.Left);
    await rest(game);
    expect(shown(world, UNSENT) === waiting, "the first list has nothing yet");
    site.list = json(pageOf(TEN_ROWS, BEST_TEN));
    await game.press(Key.Right);
    await game.press(Key.Left);
    await rest(game);
    expect(rows(world).length === ONE + TEN_ROWS && shown(world, NOTE) === waiting, `under rows it is a line of its own (${shown(world, NOTE)})`);
    world.stop();
}

async function checkNameFromRecords(): Promise<void> {
    log("--- the name button of ONLINE opens the dialog, with keys");
    const site = siteThatKeepsScores(), game = await openOnlineRecords(site, {playerName: NO_NAME}), {world, driver} = game, settings = leaderboardSettingsOf(world);
    expect(shown(world, "recordsEnterName").trim() === settings.noPlayerName, "without a name the button asks for one");
    await game.choose(TanksMenuAction.EnterName);
    expect(isNameMenuOpen(world) && panelShown(world, NAME_PANEL) && !panelShown(world, RECORDS_PANEL), "the dialog covers the records");
    const difficulty = titleMenuOf(world).difficulty;
    await game.press(Key.Left, Key.Right, Key.Down);
    expect(titleMenuOf(world).difficulty === difficulty, "the records hold still under it");
    await game.press(Key.Escape);
    expect(!isNameMenuOpen(world) && panelShown(world, RECORDS_PANEL) && driver.focusedAction() === TanksMenuAction.EnterName, "Esc closes only the dialog, and the name button has the focus again");
    await game.press(Key.Enter);
    const before = listRequests(site).length;
    for (const letter of PLAYER_NAME) driver.input.enqueue({type: "text", text: letter});
    await game.settle();
    await game.press(Key.Enter);
    expect(!isNameMenuOpen(world) && shown(world, "recordsEnterName").trim() === `NAME: ${PLAYER_NAME}`, `the button shows the name as it was typed (${shown(world, "recordsEnterName")})`);
    expect(listRequests(site).length === before + ONE && panelShown(world, RECORDS_PANEL) && driver.focusedAction() === TanksMenuAction.EnterName, "the list loads again at once, and the focus is back");
    world.stop();
}

async function checkPadAndTouch(): Promise<void> {
    log("--- a pad picks letters, and a finger taps the tabs");
    const site = siteThatKeepsScores();
    site.list = json(pageOf(TEN_ROWS, BEST_TEN));
    const game = await openRecords({site, playerName: NO_NAME}), {world, driver} = game;
    const tapPad = async (...buttons: readonly GamepadButton[]): Promise<void> => {
        for (const button of buttons) {
            driver.tapPad(button);
            await game.settle();
        }
    };
    driver.connectPad();
    await tapPad(GamepadButton.DPadUp, GamepadButton.South);
    expect(rows(world).length === ONE + TEN_ROWS, "D-pad up and SOUTH show the online list");
    await tapPad(GamepadButton.DPadUp, GamepadButton.DPadUp, GamepadButton.South);
    expect(isNameMenuOpen(world) && shownTexts(world, "nameMenuLetter").length > TEN_ROWS, "the name button opens the dialog with letters");
    expect(partsOutside(world, NAME_PANEL, TERMINAL_LAYOUT).length === NOTHING_SHOWN && driver.screenText().includes("SPACE") && driver.screenText().includes("DEL"), `the letters fit the terminal (${overflowText(partsOutside(world, NAME_PANEL, TERMINAL_LAYOUT))})`);
    await tapPad(GamepadButton.South, GamepadButton.DPadRight, GamepadButton.South, GamepadButton.DPadUp);
    for (let down = 0; down < TEN_ROWS / TWO; down++) await tapPad(GamepadButton.DPadDown);
    await tapPad(GamepadButton.South);
    expect(!isNameMenuOpen(world) && leaderboardsOf(world).playerName === "Ab" && driver.focusedAction() === TanksMenuAction.EnterName, `two letters and SAVE make a name (${leaderboardsOf(world).playerName})`);
    const tap = async (action: TanksMenuAction, rowsAbove: number): Promise<void> => {
        const button = menuButtonOf(world, action), {x, y} = centerOf(world, button), point = {x, y: y - rowsAbove};
        pressPointer(world, point, PointerKind.Touch);
        releasePointer(world, point, PointerKind.Touch);
        await game.settle();
    };
    await tap(TanksMenuAction.ShowDeviceRecords, NOTHING_SHOWN);
    expect(shownEntities(world, DEVICE_COLUMN).length === ONE && driver.focusedAction() === TanksMenuAction.ShowDeviceRecords, "a finger taps THIS DEVICE, which has the focus then");
    await tap(TanksMenuAction.ShowOnlineRecords, ONE / TWO + JUST_ABOVE);
    expect(rows(world).length === ONE + TEN_ROWS, "a finger just above ONLINE still taps it");
    world.stop();
}

async function checkResults(): Promise<void> {
    log("--- the results of a solo run ask for a name and then say the place");
    const site = siteThatKeepsScores(), game = await startTanks({site, playerName: NO_NAME}), {world, driver} = game, settings = leaderboardSettingsOf(world);
    expect(await game.play(TanksRun.Campaign) && await game.lose(RUN_SCORE), "a campaign run ends");
    expect(shown(world, RESULT_BUTTON) === settings.needsName && shown(world, RESULT_LINE) === NO_NAME && driver.focusedAction() === TanksMenuAction.Retry, "a button asks for the name, and RETRY STAGE has the focus");
    await game.press(Key.Up);
    expect(driver.focusedAction() === TanksMenuAction.EnterName, "Up reaches the name button");
    await game.press(Key.Enter, Key.Escape);
    expect(game.state.phase === TanksPhase.GameOver && !isNameMenuOpen(world) && driver.focusedAction() === TanksMenuAction.EnterName, "Esc in the dialog leaves the results open and focused");
    await game.press(Key.Enter);
    for (const letter of PLAYER_NAME) driver.input.enqueue({type: "text", text: letter});
    await game.settle();
    await game.press(Key.Enter);
    expect(game.state.phase === TanksPhase.GameOver && game.posts.length === ONE && shown(world, RESULT_LINE) === "online: 1st of 1" && shown(world, RESULT_BUTTON) === NO_NAME, `the score is sent and the line takes the button's place (${shown(world, RESULT_LINE)})`);
    expect(driver.focusedAction() === TanksMenuAction.Retry, `the focus goes to RETRY STAGE (${driver.focusedAction()})`);
    const own = row(TWO, PLAYER_NAME, RUN_SCORE, CAMPAIGN_DETAILS);
    site.post = json(pageOf(PLAYER_COUNT, BEST_TEN, own));
    await game.press(Key.Enter);
    expect(await game.playing() && tanksProgressOf(world).runBoard === undefined, "Enter plays the stage again");
    expect(await game.lose(LOWER_SCORE) && shown(world, RESULT_LINE) === "online best: 2nd of 1234", `a lower score names the best one (${shown(world, RESULT_LINE)})`);
    expect(await game.retry() && await game.lose(NO_POINTS) && shown(world, RESULT_LINE) === NO_NAME, "a run without points shows nothing, not the line of the run before");
    site.post = unreachable;
    expect(await game.quitToTitle() && await game.play(TanksRun.Survival) && await game.lose(RUN_SCORE), "a survival run ends while the site is away");
    expect(shown(world, RESULT_LINE) === `${settings.unreachable}\n${settings.notSent}`, `the results say so in two lines (${shown(world, RESULT_LINE)})`);
    expect(await game.quitToTitle() && await game.play(TanksRun.Campaign, driver.config.stages.length - ONE), "a run on the last stage starts");
    site.post = json(pageOf(PLAYER_COUNT, BEST_TEN));
    expect(await game.winLastStage() && shown(world, RESULT_LINE).startsWith("online: not in the best"), `VICTORY has the line too (${shown(world, RESULT_LINE)})`);
    world.stop();
}

async function checkCoopResults(): Promise<void> {
    log("--- the results of a co-op run show nothing of it");
    const network = new MemoryNetwork({seed: NETWORK_SEED, conditions: NETWORK_CONDITIONS}), server = await startTanksServer(network, ServerMode.Coop);
    const afterStep = (): void => {
        network.advance(FRAME_MS);
        server.world.step(FRAME_MS);
    };
    const game = await startTanks({site: siteThatKeepsScores(), playerName: NO_NAME, network, afterStep}), serverState = server.world.resources.get(TanksState);
    game.world.resources.get(NetworkClient).connect(server.url);
    expect(await game.playing(), "a player joins a co-op run");
    Object.assign(serverState, {score: RUN_SCORE, phase: TanksPhase.GameOver});
    expect(await game.driver.runUntil(() => panelShown(game.world, RESULTS_PANEL), MAX_WAIT_FRAMES), "the team's results open");
    await game.settle();
    expect(shown(game.world, RESULT_LINE) === NO_NAME && shown(game.world, RESULT_BUTTON) === NO_NAME, "without a line and without a name button");
    game.world.stop();
    server.world.stop();
}

function expectFits({world}: TanksGame, panel: string, screen: ScreenUnits, label: string): void {
    const outside = partsOutside(world, panel, screen).filter(({name}) => !PLATES.includes(name)), rim = shownEntities(world, "plate").length > NOTHING_SHOWN ? PLATE_RIM : NO_RIM;
    const {x, y, width, height} = panelArea(world, panel), framed = {x: x - rim.columns, y: y - rim.rows, width: width + rim.columns * TWO, height: height + rim.rows * TWO};
    expect(panelShown(world, panel) && outside.length === NOTHING_SHOWN && fitsScreen(framed, screen.columns, screen.rows),
        `${label}: ${panel} fits ${screen.columns.toFixed(ONE)}x${screen.rows.toFixed(ONE)} with its frame (rows ${framed.y.toFixed(TWO)} to ${(framed.y + framed.height).toFixed(TWO)}; ${overflowText(outside)})`);
}

function expectWholeTexts({world}: TanksGame, panel: string, label: string): void {
    const cut = cutTexts(world, panel);
    expect(cut.length === NOTHING_SHOWN, `${label}: ${panel} shows every text whole (${cut.join("; ")})`);
}

async function checkFit(label: string, window: PixelPresenterSize | undefined): Promise<void> {
    log(`--- everything fits ${label}`);
    const site = siteThatKeepsScores();
    site.list = json(pageOf(PLAYER_COUNT * TEN_ROWS, BEST_SURVIVORS, LAST_SURVIVOR));
    const game = await openRecords({site, window, playerName: OWN_LONG_NAME}), {world} = game, screen = window === undefined ? TERMINAL_LAYOUT : game.screenUnits(window);
    expectFits(game, RECORDS_PANEL, screen, "this device");
    await game.choose(TanksMenuAction.RecordsTable);
    await game.choose(TanksMenuAction.RecordsTable);
    site.post = unreachable;
    leaderboardsOf(world).submit({group: "survival", board: "NORMAL"}, TOP_SCORE, MOST_SURVIVAL);
    await game.choose(TanksMenuAction.ShowOnlineRecords);
    site.list = unreachable;
    await game.choose(TanksMenuAction.ShowOnlineRecords);
    expect(rows(world).length === ONE + TEN_ROWS + ONE && shown(world, NOTE).endsWith(String(TOP_SCORE)) && shown(world, NOTE).startsWith(leaderboardSettingsOf(world).unreachable), `the list is as full as it gets (${shown(world, NOTE)})`);
    expectFits(game, RECORDS_PANEL, screen, "online");
    if (window === undefined) expect(rows(world).every(line => line.split("  ").every(cell => game.driver.screenText().includes(cell))) && game.driver.screenText().includes(shown(world, NOTE)), "the terminal cuts nothing off");
    await game.choose(TanksMenuAction.EnterName);
    expectFits(game, NAME_PANEL, screen, "with keys");
    game.driver.connectPad();
    game.driver.tapPad(GamepadButton.DPadDown);
    await game.settle();
    expect(shownTexts(world, "nameMenuLetter").length > TEN_ROWS, "a pad gets the letters");
    expectFits(game, NAME_PANEL, screen, "with letters");
    expectWholeTexts(game, NAME_PANEL, "with letters");
    await game.press(Key.Escape, Key.Escape);
    expect(await game.play(TanksRun.Campaign), "a run starts");
    const progress = tanksProgressOf(world);
    expect(await game.lose(TOP_SCORE / TEN_ROWS), "and ends");
    progress.unlockedThisRun.push("HARD");
    progress.revision++;
    await game.settle();
    expect(shown(world, RESULT_LINE).split("\n").length === TWO, "the results have a record, an unlock and two online lines");
    expectFits(game, RESULTS_PANEL, screen, "not sent");
    world.stop();
}

async function expectUncovered(game: TanksGame, panel: string, phone: PhoneScreen, label: string): Promise<void> {
    const {world, driver} = game, screen = game.screenUnits(phone), free = uncoveredArea(world, screen), area = panelArea(world, panel), problems = problemsBesideCoveredEdges(world, panel, screen);
    const above = area.y - PLATE_RIM.rows - free.y, below = free.y + free.height - area.y - area.height - PLATE_RIM.rows;
    expect(problems === NO_PROBLEMS && Math.min(above, below) >= -FRAME_TOLERANCE_UNITS, `${label}: ${panel} and its frame stay clear of the covered edges (${above.toFixed(TWO)} rows left above, ${below.toFixed(TWO)} below; ${problems})`);
    expectWholeTexts(game, panel, label);
    const wrong = await wrongButtonsUnderFinger(world, panel, () => driver.step());
    expect(wrong.length === NOTHING_SHOWN, `${label}: a finger presses the button it is on (${wrong.join("; ")})`);
}

async function checkPhone(phone: PhoneScreen): Promise<void> {
    log(`--- everything stays clear of the covered edges of ${phone.label}`);
    const site = siteThatKeepsScores();
    site.list = json(pageOf(PLAYER_COUNT * TEN_ROWS, BEST_SURVIVORS, LAST_SURVIVOR));
    const game = await startTanks({site, window: phone, covered: phone.covered, playerName: NO_NAME}), {world, driver} = game;
    const tap = async (action: TanksMenuAction): Promise<void> => {
        const point = centerOf(world, menuButtonOf(world, action));
        pressPointer(world, point, PointerKind.Touch);
        await driver.step();
        releasePointer(world, point, PointerKind.Touch);
        await game.settle();
    };
    const loseWithUnlock = async (): Promise<void> => {
        expect(await game.play(TanksRun.Campaign) && await game.lose(TOP_SCORE / TEN_ROWS), "a run ends");
        const progress = tanksProgressOf(world);
        progress.unlockedThisRun.push("HARD");
        progress.revision++;
        await game.settle();
    };
    if (phone.hasTouchControls) driver.connectTouchControls();
    await loseWithUnlock();
    expect(shown(world, RESULT_BUTTON) !== NO_NAME, "the results ask for a name");
    await expectUncovered(game, RESULTS_PANEL, phone, "asking for a name");
    expect(await game.quitToTitle(), "back on the title");
    await tap(TanksMenuAction.Records);
    await expectUncovered(game, RECORDS_PANEL, phone, "this device");
    await tap(TanksMenuAction.ShowOnlineRecords);
    await tap(TanksMenuAction.EnterName);
    driver.input.enqueue({type: "text", text: LONG_NAME});
    await game.settle();
    expect(shownTexts(world, "nameMenuLetter").length > TEN_ROWS, "a finger gets the letters");
    if (phone.hasTouchControls) holdTouchStick(world);
    await expectUncovered(game, NAME_PANEL, phone, "with a typed name");
    if (phone.hasTouchControls) releaseTouchStick(world);
    await game.press(Key.Escape);
    site.post = unreachable;
    leaderboardsOf(world).rename(OWN_LONG_NAME);
    leaderboardsOf(world).submit({group: "survival", board: "NORMAL"}, TOP_SCORE, MOST_SURVIVAL);
    await tap(TanksMenuAction.RecordsTable);
    await rest(game);
    site.list = unreachable;
    await tap(TanksMenuAction.ShowOnlineRecords);
    expect(rows(world).length === ONE + TEN_ROWS + ONE && shown(world, NOTE).endsWith(String(TOP_SCORE)) && shown(world, NOTE).startsWith(leaderboardSettingsOf(world).unreachable), `the list is as full as it gets (${shown(world, NOTE)})`);
    await expectUncovered(game, RECORDS_PANEL, phone, "online");
    await game.press(Key.Right);
    await rest(game);
    expect(shown(world, MESSAGE) !== NO_NAME, "a list that was never loaded says so in the middle");
    await expectUncovered(game, RECORDS_PANEL, phone, "online without a list");
    await game.press(Key.Escape);
    await loseWithUnlock();
    expect(shown(world, RESULT_LINE).split("\n").length === TWO, "the results say in two lines that the score is not sent");
    await expectUncovered(game, RESULTS_PANEL, phone, "not sent");
    world.stop();
}

async function main(): Promise<void> {
    await checkNothingOffered("no site", undefined);
    const plainHost = siteThatKeepsScores();
    plainHost.offer = text("", NOT_FOUND);
    await checkNothingOffered("a site without online scores", plainHost);
    await checkTabs();
    await checkTables();
    await checkUnsent();
    await checkNameFromRecords();
    await checkPadAndTouch();
    await checkResults();
    await checkCoopResults();
    await checkFit("the smallest terminal", undefined);
    for (const [label, size] of WINDOWS) await checkFit(label, size);
    for (const phone of PHONE_SCREENS) await checkPhone(phone);
    finishTest("tanks online screens integration test");
}

void main();

import {NULL_ENTITY} from "../../../src/engine/core";
import {GamepadButton, Key, PointerKind} from "../../../src/engine/input";
import {leaderboardSettingsOf, leaderboardsOf} from "../../../src/engine/leaderboards";
import {json, NOT_FOUND, OFFER_URL, pageOf, row, text, unreachable} from "../../../src/engine/leaderboards/leaderboardTestRig";
import type {ScriptedSite} from "../../../src/engine/leaderboards/leaderboardTestRig";
import {isNameMenuOpen} from "../../../src/engine/leaderboards/menu";
import type {PlatformSite} from "../../../src/engine/platform";
import {formatHudText, UiBox, UiButton, UiText} from "../../../src/engine/ui";
import {TextColor} from "../../../src/engine/rendering";
import {MarbleMarathon, MarbleMedal, MarblePhase, MarbleRecord, MarbleUiStyle, TitlePanel} from "../../../demo/marble/generated/resources";
import {attractPlaybackOf} from "../../../demo/marble/scripts/attractPlayback";
import {secondsText} from "../../../demo/marble/scripts/levels";
import {MarbleMenuAction} from "../../../demo/marble/scripts/menuComponents";
import {FRAME_MS} from "../../support/marble/driver";
import {PLAYS_BY_LEVEL} from "../../support/marble/levelPlays";
import {playFirstRoll} from "../../support/marble/levelRoutes";
import {isInUiTree, PLAYER_NAME, shownEntities, shownTexts, siteThatKeepsScores, takePlayerName} from "../../support/onlineScores";
import {PHONE_SCREENS} from "../../support/phoneScreens";
import type {PhoneScreen} from "../../support/phoneScreens";
import {cutTexts, fitsScreen, panelArea, panelEntity, panelShown, problemsBesideCoveredEdges} from "../../support/uiPanels";
import {wrongButtonsUnderFinger} from "../../support/uiPointer";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {progressStore, record, startCellsMarble, startPixelsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";
import type {TerminalSize} from "../../support/marble/screen";

const FIRST_LEVEL = 0;
const LANES_LEVEL = 1;
const LAST_LEVEL = 23;
const FIRST_WORLD = 0;
const SECOND_WORLD = 1;
const CLEARED_MS = 30000;
const RUN_MS = 23400;
const BEST_MS = 12340;
const NO_FALLS = 0;
const RUN_DETAILS = {falls: 3, gems: 2};
const NO_REQUESTS = 0;
const ONE_SCORE = 1;
const TWO_RUNS = 2;
const TEN_ROWS = 10;
const THREE_ROWS = 3;
const UNSEEN_LEVEL = 5;
const HALF = 0.5;
const NEXT_TO_TAB = 0.4;
const NO_ROWS = 0;
const OWN_PLACE = 34;
const PLAYER_COUNT = 1234;
const MOST_FALLS = 9999;
const PAGE_REST_FRAMES = 15;
const SETTLE_FRAMES = 10;
const OPENING_FRAMES = 6;
const EXTRA_MS = 1000;
const GOES_OVER_FRAMES = 30;
const CSS_PX_PER_COLUMN = 8;
const CSS_PX_PER_ROW = 16;
const HEIGHT_TOLERANCE = 0.001;
const NO_PROBLEMS = "";
const MARATHON_RUN = true;
const SINGLE_RUN = false;
const LONGEST_NAME = "WWWWWWWWWWWW";
const RECORDS_PANEL = "recordsPanel";
const RESULTS_PANEL = "resultsPanel";
const MARATHON_PANEL = "marathonResultsPanel";
const ONLINE_LINE = "resultOnline";
const NAME_BUTTON = "resultEnterName";
const DEVICE_TAB = "recordsDeviceTab";
const ONLINE_TAB = "recordsOnlineTab";
const ODD_NAMES = ["!'_-.x", "O'Neil-_.", "WWWWWWWWWWWW"];
const PLAIN_NAMES = ["Tom", ...ODD_NAMES, "Ann", "Bo", "Cy", "Dee", "Eve", "Flo"];
const BEST_TEN = PLAIN_NAMES.map((name, index) => row(index + 1, name, BEST_MS + index * EXTRA_MS, RUN_DETAILS));
const LONGEST_TEN = BEST_TEN.map(({place, score}) => row(place, `${LONGEST_NAME.slice(1)}${place % TEN_ROWS}`, score, {falls: MOST_FALLS, gems: THREE_ROWS}));
const EVERY_LETTER_OF_MIA: readonly string[] = [...PLAYER_NAME];

const SCREENS: readonly (readonly [label: string, size: TerminalSize])[] = [
    ["1280x720", screenOf(1280, 720)], ["1920x1080", screenOf(1920, 1080)], ["a phone at 844x390", screenOf(844, 390)], ["the smallest layout", {columns: 80, rows: 28}],
];

function screenOf(widthPx: number, heightPx: number): TerminalSize {
    return {columns: widthPx / CSS_PX_PER_COLUMN, rows: heightPx / CSS_PX_PER_ROW};
}

async function clearedStore(): Promise<ReturnType<typeof progressStore>> {
    const {levels} = (await import("../../../demo/marble/assets/config.asset.json")).default.fields;
    return progressStore(levels.map(({id}) => record(id, CLEARED_MS, NO_FALLS, MarbleMedal.Silver, THREE_ROWS)), levels.map(({id}) => id));
}

type MarbleStart = typeof startCellsMarble;

async function settle({world, driver}: MarbleSession): Promise<void> {
    await leaderboardsOf(world).settled();
    driver.settleMenu();
}

async function choose(session: MarbleSession, action: MarbleMenuAction): Promise<void> {
    session.driver.focusButton(action);
    session.driver.press(Key.Enter);
    await settle(session);
}

async function turnPage(session: MarbleSession, key: Key): Promise<void> {
    session.driver.press(key);
    session.driver.step(PAGE_REST_FRAMES);
    await settle(session);
}

async function openRecords(site: PlatformSite | undefined, start: MarbleStart = startPixelsMarble): Promise<MarbleSession> {
    const session = await start(progressStore([], []), undefined, site);
    expect(await session.driver.titleLoaded(), "the title opens");
    await takePlayerName(session.world);
    await choose(session, MarbleMenuAction.OpenRecords);
    return session;
}

async function typeName(session: MarbleSession): Promise<void> {
    const {driver, world} = session;
    driver.settleMenu();
    for (const letter of EVERY_LETTER_OF_MIA) driver.type(letter);
    driver.press(Key.Enter);
    driver.settleMenu();
    expect(!isNameMenuOpen(world), "Enter in the name dialog closes it");
    await settle(session);
}

function buttonsReachedWithDown({driver}: MarbleSession): ReadonlySet<string | undefined> {
    return new Set(Array.from({length: Object.keys(MarbleMenuAction).length}, () => {
        driver.press(Key.Down);
        return driver.focusedButton()?.action;
    }));
}

async function checkLevelIsSentOnce(): Promise<void> {
    log("--- a finished level is sent once, with its time, falls and gems");
    const site = siteThatKeepsScores(), session = await startCellsMarble(progressStore([record("first-roll", CLEARED_MS, NO_FALLS)], []), undefined, site), {driver, world} = session;
    expect(await driver.startLevelFromTitle(FIRST_LEVEL), "the first level starts");
    await takePlayerName(world);
    driver.step(GOES_OVER_FRAMES);
    driver.press(Key.R);
    expect(await driver.levelLoaded() && site.posts.length === NO_REQUESTS, "neither old records nor an unfinished run are sent");
    expect(playFirstRoll(driver), "the bot clears the level");
    driver.release();
    driver.awaitResults();
    await settle(session);
    const {elapsedMs, falls, gems} = driver.state;
    const wanted = {name: PLAYER_NAME, score: Math.round(elapsedMs), details: {falls, gems}};
    expect(site.posts.length === ONE_SCORE && JSON.stringify(site.posts[0]) === JSON.stringify(wanted), `the site gets ${JSON.stringify(wanted)} (${JSON.stringify(site.posts)})`);
    expect(site.lines.at(-1) === `POST ${OFFER_URL}/scores/level/first-roll`, "the score goes to the level's own board");
    expect(shownTexts(world, ONLINE_LINE).join() === "Online: 1st of 1", `the results show the place (${shownTexts(world, ONLINE_LINE).join()})`);
    expect(!isInUiTree(world, driver.button(MarbleMenuAction.EnterName)), "a named player isn't asked for a name");
    world.stop();
}

async function checkMarathonIsSent(): Promise<void> {
    log("--- a marathon sends each of its levels and itself");
    const site = siteThatKeepsScores(), session = await startCellsMarble(await clearedStore(), undefined, site), {driver, world} = session, config = driver.config;
    expect(await driver.startMarathonFromTitle(SECOND_WORLD), "the marathon of World 2 starts");
    await takePlayerName(world);
    const firstLevel = config.levelSets[FIRST_WORLD].levelCount, count = config.levelSets[SECOND_WORLD].levelCount;
    for (let index = firstLevel; index < firstLevel + count; index++) {
        expect(PLAYS_BY_LEVEL[index](driver) && driver.won, `the bot clears ${config.levels[index].name}`);
        driver.release();
        driver.awaitResults();
        await settle(session);
        if (index + ONE_SCORE === firstLevel + count) break;
        expect(site.posts.length === index - firstLevel + ONE_SCORE, "each level is sent once, and an unfinished marathon isn't");
        driver.press(Key.Enter);
        expect(await driver.levelLoaded(), "the next level starts");
    }
    const {finishedMs, finishedFalls, finishedGems} = world.resources.get(MarbleMarathon), boards = site.lines.filter(line => line.startsWith("POST")).map(line => line.split("/scores/")[1]);
    const wantedBoards = [...config.levels.slice(firstLevel, firstLevel + count).map(({id}) => `level/${id}`), "marathon/world-2"];
    expect(boards.join() === wantedBoards.join(), `the site gets ${wantedBoards.join(", ")} (${boards.join(", ")})`);
    const wanted = {name: PLAYER_NAME, score: Math.round(finishedMs), details: {falls: finishedFalls, gems: finishedGems}};
    expect(JSON.stringify(site.posts.at(-1)) === JSON.stringify(wanted), `the marathon is sent as ${JSON.stringify(wanted)}`);
    expect(shownTexts(world, "marathonOnline").join() === "Online: 1st of 1", "the marathon results show the place");
    world.stop();
}

async function checkAttractSendsNothing(): Promise<void> {
    log("--- the runs replayed on the title are never sent");
    const site = siteThatKeepsScores(), session = await startCellsMarble(progressStore([], []), undefined, site), {driver, world} = session;
    expect(await driver.titleLoaded(), "the title opens");
    await takePlayerName(world);
    const attract = attractPlaybackOf(world), runsSeen: number[] = [];
    driver.observeSteps(() => {
        if (attract.playing && runsSeen.at(-1) !== attract.runIndex) runsSeen.push(attract.runIndex);
    });
    for (let run = 0; run <= TWO_RUNS + TWO_RUNS && runsSeen.length <= TWO_RUNS; run++) driver.stepUntil(() => runsSeen.length > TWO_RUNS);
    driver.stopObservingSteps();
    await settle(session);
    expect(runsSeen.length > TWO_RUNS, `whole runs replayed to their goal (${runsSeen.join(", ")})`);
    expect(site.posts.length === NO_REQUESTS && leaderboardsOf(world).sentScoreOf({group: "level", board: "first-roll"}) === undefined, "nothing was sent or kept for sending");
    world.stop();
}

async function checkNothingOffered(label: string, site: ScriptedSite | undefined): Promise<void> {
    log(`--- ${label}: the records and the results stay as they are`);
    const session = await openRecords(site, startCellsMarble), {driver, world} = session;
    expect(panelShown(world, RECORDS_PANEL) && !panelShown(world, DEVICE_TAB) && !panelShown(world, ONLINE_TAB) && !panelShown(world, "onlineRecordsName"), "the records show no tabs and no name button");
    const reached = buttonsReachedWithDown(session), usual: readonly string[] = [MarbleMenuAction.PreviousPage, MarbleMenuAction.ClosePanel, MarbleMenuAction.NextPage];
    expect(reached.size === usual.length && usual.every(action => reached.has(action)), `the focus reaches only the usual buttons (${[...reached].join(", ")})`);
    driver.press(Key.Escape);
    driver.settleMenu();
    expect(await driver.startLevelFromTitle(FIRST_LEVEL) && playFirstRoll(driver), "the bot clears the first level");
    driver.release();
    driver.awaitResults();
    await settle(session);
    const onResults = buttonsReachedWithDown(session);
    expect(shownTexts(world, ONLINE_LINE).length === NO_ROWS && !onResults.has(MarbleMenuAction.EnterName) && onResults.size === THREE_ROWS, `the results show no online line and only their three buttons (${[...onResults].join(", ")})`);
    expect(site === undefined || site.posts.length === NO_REQUESTS, "nothing is sent");
    world.stop();
}

async function checkNameFromResults(): Promise<void> {
    log("--- without a name the results offer to enter one, and the score is sent afterwards");
    const site = siteThatKeepsScores(), session = await startCellsMarble(progressStore([], []), undefined, site), {driver, world} = session;
    expect(await driver.startLevelFromTitle(FIRST_LEVEL) && playFirstRoll(driver), "the bot clears the first level");
    driver.release();
    driver.awaitResults();
    await settle(session);
    const settings = leaderboardSettingsOf(world);
    expect(shownTexts(world, NAME_BUTTON).join() === settings.needsName && shownTexts(world, ONLINE_LINE).length === NO_ROWS, "a button asks for the name, and there is no line");
    expect(driver.focusedButton()?.action === MarbleMenuAction.NextLevel && site.posts.length === NO_REQUESTS, "Next level has the first focus, and nothing is sent yet");
    driver.press(Key.Up);
    expect(driver.focusedButton()?.action === MarbleMenuAction.EnterName, "Up from the first button reaches the name button, the last one");
    driver.press(Key.Enter);
    driver.settleMenu();
    expect(isNameMenuOpen(world) && !panelShown(world, RESULTS_PANEL), "it opens the name dialog over the results");
    driver.type("r");
    driver.press(Key.R);
    driver.press(Key.Down);
    expect(driver.state.phase === MarblePhase.Won && isNameMenuOpen(world), "the results hold still while a name is typed");
    driver.press(Key.Escape);
    driver.settleMenu();
    expect(!isNameMenuOpen(world) && panelShown(world, RESULTS_PANEL) && driver.focusedButton()?.action === MarbleMenuAction.EnterName && driver.state.phase === MarblePhase.Won, "Esc only closes the dialog and gives the name button its focus back");
    driver.press(Key.Enter);
    await typeName(session);
    expect(site.posts.length === ONE_SCORE && leaderboardsOf(world).playerName === PLAYER_NAME, `the score is sent once the player has a name (${JSON.stringify(site.posts)})`);
    expect(shownTexts(world, ONLINE_LINE).join() === "Online: 1st of 1" && shownTexts(world, NAME_BUTTON).length === NO_ROWS, "the line takes the button's place");
    expect(driver.focusedButton()?.action === MarbleMenuAction.NextLevel, `the focus goes to Next level (${driver.focusedButton()?.action})`);
    driver.press(Key.Enter);
    expect(await driver.levelLoaded() && driver.state.levelIndex === LANES_LEVEL, "Next level works as before");
    world.stop();
}

function rowTexts(session: MarbleSession): readonly string[] {
    const columns = ["Place", "Name", "Time", "Falls", "Gems"].map(column => shownTexts(session.world, `onlineRecord${column}`));
    return columns[0].map((_, index) => columns.map(texts => texts[index]).join(" | "));
}

async function checkOnlineView(): Promise<void> {
    log("--- the online view lists the best ten and the player's own row");
    const site = siteThatKeepsScores();
    site.list = json(pageOf(NO_ROWS, []));
    const session = await openRecords(site), {driver, world} = session, config = driver.config, settings = leaderboardSettingsOf(world);
    const listRequests = (): number => site.lines.filter(line => line.startsWith("GET") && line.includes("/scores/")).length;
    expect(shownTexts(world, DEVICE_TAB).join() === settings.thisDevice && shownTexts(world, ONLINE_TAB).join() === settings.online, "two tabs stand under the title");
    expect(shownTexts(world, "recordsPlace1").length === ONE_SCORE && rowTexts(session).length === NO_ROWS && listRequests() === NO_REQUESTS, "the panel opens on this device and asks the site for nothing");
    const heights = new Set<string>(), keepHeight = (): unknown => heights.add(panelArea(world, RECORDS_PANEL).height.toFixed(THREE_ROWS));
    driver.observeSteps(keepHeight);
    await choose(session, MarbleMenuAction.ShowOnlineRecords);
    expect(shownTexts(world, "recordsPlace1").length === NO_ROWS && rowTexts(session).length === NO_ROWS && shownTexts(world, "onlineRecordsMessageStatus").join() === settings.noScores, "an empty board says so");
    expect(shownTexts(world, "onlineRecordsHeaderName").length === NO_ROWS && shownTexts(world, "onlineRecordsStatus").length === NO_ROWS, "in the middle, without column heads and not at the bottom as well");
    expect(listRequests() === ONE_SCORE, "opening the view asks for its list once");

    site.list = json(pageOf(THREE_ROWS, [...BEST_TEN.slice(0, TWO_RUNS), row(THREE_ROWS, PLAYER_NAME, RUN_MS, RUN_DETAILS)]));
    const askedBefore = listRequests();
    driver.press(Key.Left);
    driver.press(Key.Right);
    await turnPage(session, Key.Right);
    expect(listRequests() === askedBefore + ONE_SCORE, "turning quickly past pages asks only for the page it rests on");
    const own = `3. | ${PLAYER_NAME} | ${secondsText(RUN_MS)} s | 3 | 2/3`;
    expect(rowTexts(session).length === THREE_ROWS && rowTexts(session)[TWO_RUNS] === own, `Right turns the page in the online view (${rowTexts(session).join("; ")})`);
    expect(shownTexts(world, "recordsHeading").join().includes(config.levels[LANES_LEVEL].name) && site.lines.at(-1)?.includes("/scores/level/lanes") === true, "the list is the next level's");

    site.list = json(pageOf(TEN_ROWS, BEST_TEN));
    driver.press(Key.Right);
    expect(shownTexts(world, "onlineRecordsMessageStatus").join() === settings.loading && rowTexts(session).length === NO_ROWS, "a page not seen before says that it loads");
    driver.step(PAGE_REST_FRAMES);
    await settle(session);
    expect(rowTexts(session).length === TEN_ROWS && shownTexts(world, "onlineRecordGapDots").length === NO_ROWS, "ten rows show without a gap");
    expect(shownTexts(world, "onlineRecordName").join() === PLAIN_NAMES.join(), `names show exactly as they are (${shownTexts(world, "onlineRecordName").join()})`);

    site.list = json(pageOf(PLAYER_COUNT, BEST_TEN, row(OWN_PLACE, PLAYER_NAME, RUN_MS, RUN_DETAILS)));
    await turnPage(session, Key.Right);
    expect(rowTexts(session).length === TEN_ROWS + ONE_SCORE && rowTexts(session)[TEN_ROWS].startsWith(`${OWN_PLACE}. | ${PLAYER_NAME}`) && shownTexts(world, "onlineRecordGapDots").length === ONE_SCORE, "the own row follows the best ten after a gap");

    site.list = unreachable;
    driver.press(Key.Left);
    expect(rowTexts(session).length === TEN_ROWS, "a list seen before shows at once while it loads again");
    driver.step(PAGE_REST_FRAMES);
    await settle(session);
    expect(rowTexts(session).length === TEN_ROWS && shownTexts(world, "onlineRecordsStatus").join() === settings.unreachable, "without the site the last list stays, with a note");

    expect(shownTexts(world, "onlineRecordsHeaderName").length === ONE_SCORE && shownTexts(world, "onlineRecordsMessageStatus").length === NO_ROWS, "the heads stay over the last list");

    site.post = unreachable;
    leaderboardsOf(world).submit({group: "level", board: config.levels[TWO_RUNS].id}, BEST_MS, RUN_DETAILS);
    await settle(session);
    const unsent = formatHudText("{notSent}: {time} s", {notSent: settings.notSent, time: secondsText(BEST_MS)});
    expect(shownTexts(world, "onlineRecordsUnsent").join() === unsent, `a waiting score is named ("${shownTexts(world, "onlineRecordsUnsent").join()}")`);
    leaderboardsOf(world).submit({group: "level", board: config.levels[UNSEEN_LEVEL].id}, BEST_MS, RUN_DETAILS);
    for (let page = TWO_RUNS; page < UNSEEN_LEVEL; page++) await turnPage(session, Key.Right);
    const middle = ["onlineRecordsMessageStatus", "onlineRecordsMessageUnsent"].map(name => shownTexts(world, name).join());
    expect(middle.join() === [settings.unreachable, unsent].join() && shownTexts(world, "onlineRecordsHeaderName").length === NO_ROWS, `a list never seen says in the middle that the site is away and what waits (${middle.join(", ")})`);
    for (let page = TWO_RUNS; page < UNSEEN_LEVEL; page++) await turnPage(session, Key.Left);
    driver.focusButton(MarbleMenuAction.ShowDeviceRecords);
    driver.press(Key.Enter);
    driver.settleMenu();
    driver.press(Key.Right);
    expect(shownTexts(world, "recordsPlace1").length === ONE_SCORE && shownTexts(world, "recordsHeading").join().includes(config.levels[THREE_ROWS].name), "Right turns the pages of this device too");
    driver.stopObservingSteps();
    expect(heights.size === ONE_SCORE, `the panel keeps its height on every page of both views (${[...heights].join(", ")})`);

    await choose(session, MarbleMenuAction.ShowOnlineRecords);
    driver.press(Key.Escape);
    driver.settleMenu();
    await choose(session, MarbleMenuAction.OpenRecords);
    expect(shownTexts(world, "recordsPlace1").length === ONE_SCORE, "opened again, the panel starts on this device");
    world.stop();
}

async function checkOwnRowAndTabColors(): Promise<void> {
    log("--- the own row and the shown tab stand out, apart from the focus");
    const site = siteThatKeepsScores();
    site.list = json(pageOf(TWO_RUNS, [BEST_TEN[0], row(TWO_RUNS, PLAYER_NAME, RUN_MS, RUN_DETAILS)]));
    const session = await openRecords(site), {driver, world} = session, style = world.resources.get(MarbleUiStyle), entities = world.entityManager;
    const tabFill = (tab: string): TextColor | undefined => entities.getComponent<UiBox>(panelEntity(world, tab) ?? NULL_ENTITY, UiBox)?.background;
    await choose(session, MarbleMenuAction.ShowOnlineRecords);
    const [mark] = style.worldColors, {fill, selectedFill, selectedText, text: plainText} = style.button;
    const focusedFill = entities.getComponent<UiBox>(panelEntity(world, ONLINE_TAB) ?? NULL_ENTITY, UiBox)?.focusedBackground;
    expect(tabFill(ONLINE_TAB) === mark && tabFill(DEVICE_TAB) === fill && focusedFill === selectedFill && mark !== selectedFill, "the shown tab has a fill of its own, and the focus another");
    driver.focusButton(MarbleMenuAction.ShowDeviceRecords);
    driver.focusButton(MarbleMenuAction.ClosePanel);
    driver.settleMenu();
    const textOf = (tab: string): TextColor | undefined => entities.getComponent<UiButton>(panelEntity(world, tab) ?? NULL_ENTITY, UiButton)?.foreground;
    expect(tabFill(ONLINE_TAB) === mark && textOf(ONLINE_TAB) === selectedText && textOf(DEVICE_TAB) === plainText, "the mark stays when the focus passes over the tabs");
    const bars = shownEntities(world, "onlineRecordRow").map(entity => entities.getComponent<UiBox>(entity, UiBox)?.background);
    const nameColors = shownEntities(world, "onlineRecordName").map(entity => entities.getComponent<UiText>(entity, UiText)?.foreground), {rowColor, ownRowColor} = driver.config.records.online;
    expect(bars.length === TWO_RUNS && bars[0] === TextColor.DEFAULT && bars[1] === style.button.hoverFill, "only the own row has a bar");
    expect(nameColors[0] === rowColor && nameColors[1] === ownRowColor && rowColor !== ownRowColor, "the own row has its own text colour");
    world.stop();
}

async function checkNameFromRecords(): Promise<void> {
    log("--- the name button of the online view opens the dialog, and the list loads again after it");
    const site = siteThatKeepsScores(), session = await startPixelsMarble(progressStore([], []), undefined, site), {driver, world} = session, settings = leaderboardSettingsOf(world);
    expect(await driver.titleLoaded(), "the title opens");
    await settle(session);
    await choose(session, MarbleMenuAction.OpenRecords);
    await choose(session, MarbleMenuAction.ShowOnlineRecords);
    expect(shownTexts(world, "onlineRecordsName").join() === settings.noPlayerName, "without a name the button asks for one");
    await choose(session, MarbleMenuAction.EnterName);
    const heading = shownTexts(world, "nameMenuHeading").join();
    expect(isNameMenuOpen(world) && heading === settings.nameHeading && !panelShown(world, RECORDS_PANEL), "the dialog covers the records");
    driver.press(Key.Escape);
    driver.settleMenu();
    expect(driver.state.titlePanel === TitlePanel.Records && panelShown(world, RECORDS_PANEL) && !isNameMenuOpen(world), "Esc closes the dialog only");
    const before = site.requests.length;
    await choose(session, MarbleMenuAction.EnterName);
    await typeName(session);
    expect(shownTexts(world, "onlineRecordsName").join() === formatHudText(settings.playerName, {name: PLAYER_NAME}) && driver.focusedButton()?.action === MarbleMenuAction.EnterName, "the button shows the name and has the focus again");
    expect(site.lines.slice(before).some(line => line.startsWith("GET") && line.includes(`name=${PLAYER_NAME}`)), "the list is loaded again for the new name");
    world.stop();
}

async function checkOtherDevices(): Promise<void> {
    log("--- the tabs work with a pad and with touch");
    const site = siteThatKeepsScores();
    site.list = json(pageOf(TEN_ROWS, BEST_TEN));
    const session = await openRecords(site), {driver, world} = session;
    driver.connectPad();
    for (let press = 0; press < TWO_RUNS; press++) driver.tapPad(GamepadButton.DPadUp);
    expect(driver.focusedButton()?.action === MarbleMenuAction.ShowOnlineRecords, `D-pad up from Back reaches the ONLINE tab (${driver.focusedButton()?.action})`);
    driver.tapPad(GamepadButton.South);
    await settle(session);
    expect(rowTexts(session).length === TEN_ROWS, "A shows the online list");
    expect(driver.click(driver.button(MarbleMenuAction.ShowDeviceRecords), PointerKind.Touch), "a finger taps THIS DEVICE");
    driver.settleMenu();
    expect(rowTexts(session).length === NO_ROWS, "the tap goes back to this device");
    expect(driver.click(driver.button(MarbleMenuAction.ShowOnlineRecords), PointerKind.Mouse), "a click hits ONLINE");
    await settle(session);
    expect(rowTexts(session).length === TEN_ROWS, "the click shows the online list");
    const tab = panelArea(world, DEVICE_TAB), nextToTab = tab.y - tab.height * NEXT_TO_TAB;
    driver.click(driver.button(MarbleMenuAction.ShowOnlineRecords), PointerKind.Touch);
    driver.touchAt(tab.x + tab.width * HALF, nextToTab);
    driver.settleMenu();
    expect(rowTexts(session).length === NO_ROWS, "a finger just above THIS DEVICE still taps it");
    world.stop();
}

function expectFits({world}: MarbleSession, panel: string, {columns, rows}: TerminalSize, label: string): void {
    const area = panelArea(world, panel);
    const inside = area.y + area.height <= rows + HEIGHT_TOLERANCE && fitsScreen({...area, height: Math.min(area.height, rows - area.y)}, columns, rows);
    expect(inside, `${label}: ${panel} fits (${JSON.stringify(area)})`);
}

async function checkFit(label: string, size: TerminalSize): Promise<void> {
    log(`--- the panels fit ${label}`);
    const site = siteThatKeepsScores(), session = await startPixelsMarble(await clearedStore(), size, site), {driver, world} = session, leaderboards = leaderboardsOf(world);
    const longest = row(OWN_PLACE * PLAYER_COUNT, PLAYER_NAME, CLEARED_MS, {falls: MOST_FALLS, gems: THREE_ROWS});
    site.list = json(pageOf(PLAYER_COUNT * PLAYER_COUNT, BEST_TEN, longest));
    expect(await driver.titleLoaded(), "the title opens");
    driver.focusButton(MarbleMenuAction.OpenRecords);
    driver.press(Key.Enter);
    driver.step(OPENING_FRAMES);
    expectFits(session, RECORDS_PANEL, size, "this device");
    await choose(session, MarbleMenuAction.ShowOnlineRecords);
    expectFits(session, RECORDS_PANEL, size, "online");
    driver.press(Key.Escape);
    driver.settleMenu();

    const config = driver.config, lastBoard = {group: "level", board: config.levels[LAST_LEVEL].id};
    expect(await driver.startLevelFromTitle(FIRST_LEVEL), "a level starts");
    leaderboards.submit(lastBoard, RUN_MS, RUN_DETAILS);
    const won = {phase: MarblePhase.Won, celebrationRemainingMs: 0, elapsedMs: RUN_MS, previousBestMs: CLEARED_MS, falls: MOST_FALLS, gems: THREE_ROWS, medal: MarbleMedal.Silver, record: MarbleRecord.NewBest, rank: TWO_RUNS};
    Object.assign(driver.state, won, {levelIndex: LAST_LEVEL});
    driver.step(SETTLE_FRAMES);
    expect(shownTexts(world, NAME_BUTTON).length === ONE_SCORE, "the results ask for a name");
    expectFits(session, RESULTS_PANEL, size, "asking for a name");
    site.post = unreachable;
    await takePlayerName(world);
    driver.step(SETTLE_FRAMES);
    expect(shownTexts(world, ONLINE_LINE).join().includes(leaderboardSettingsOf(world).notSent), "the results say that the score was not sent");
    expectFits(session, RESULTS_PANEL, size, "not sent");
    driver.state.phase = MarblePhase.Playing;
    driver.settleMenu();
    Object.assign(world.resources.get(MarbleMarathon), {active: true, setIndex: FIRST_WORLD, levelsDone: config.levelSets[FIRST_WORLD].levelCount, finishedMs: RUN_MS, finishedFalls: MOST_FALLS, finishedGems: TEN_ROWS, rank: TWO_RUNS});
    leaderboards.submit({group: "marathon", board: "world-1"}, RUN_MS, RUN_DETAILS);
    await leaderboards.settled();
    Object.assign(driver.state, won, {levelIndex: FIRST_LEVEL});
    driver.step(SETTLE_FRAMES);
    expect(shownTexts(world, "marathonOnline").length === ONE_SCORE, "the marathon results say it too");
    expectFits(session, MARATHON_PANEL, size, "not sent");
    world.stop();
}

async function expectUncovered({world, driver}: MarbleSession, panel: string, size: TerminalSize, label: string): Promise<void> {
    const problems = problemsBesideCoveredEdges(world, panel, size);
    expect(problems === NO_PROBLEMS, `${label}: ${panel} stays clear of the covered edges (${problems})`);
    const cut = cutTexts(world, panel);
    expect(cut.length === NO_ROWS, `${label}: ${panel} shows every text whole (${cut.join("; ")})`);
    const wrong = await wrongButtonsUnderFinger(world, panel, () => driver.step());
    expect(wrong.length === NO_ROWS, `${label}: a finger presses the button it is on (${wrong.join("; ")})`);
}

async function checkPhone(phone: PhoneScreen): Promise<void> {
    log(`--- the panels stay clear of the covered edges of ${phone.label}`);
    const size = screenOf(phone.widthPx, phone.heightPx), site = siteThatKeepsScores(), session = await startPixelsMarble(await clearedStore(), size, site, phone.covered), {driver, world} = session;
    const leaderboards = leaderboardsOf(world), config = driver.config, [firstLevel] = config.levels, marathon = world.resources.get(MarbleMarathon);
    site.list = json(pageOf(PLAYER_COUNT * PLAYER_COUNT, LONGEST_TEN, row(OWN_PLACE * PLAYER_COUNT, LONGEST_NAME, CLEARED_MS, {falls: MOST_FALLS, gems: THREE_ROWS})));
    if (phone.hasTouchControls) driver.connectTouchControls();
    const won = {phase: MarblePhase.Won, celebrationRemainingMs: 0, elapsedMs: RUN_MS, previousBestMs: CLEARED_MS, falls: MOST_FALLS, gems: THREE_ROWS, medal: MarbleMedal.Silver, record: MarbleRecord.NewBest, rank: TWO_RUNS};
    const showResults = async (marathonIsOver: boolean): Promise<void> => {
        driver.state.phase = MarblePhase.Playing;
        driver.settleMenu();
        Object.assign(marathon, {active: marathonIsOver, setIndex: FIRST_WORLD, levelsDone: config.levelSets[FIRST_WORLD].levelCount, finishedMs: RUN_MS, finishedFalls: MOST_FALLS, finishedGems: TEN_ROWS, rank: TWO_RUNS});
        Object.assign(driver.state, won, {levelIndex: marathonIsOver ? FIRST_LEVEL : LAST_LEVEL});
        driver.step(SETTLE_FRAMES);
        await settle(session);
    };
    const checkBothResults = async (line: string, button: string, label: string): Promise<void> => {
        await showResults(MARATHON_RUN);
        expect(shownTexts(world, `marathon${line}`).length === ONE_SCORE, `the marathon results are ${label}`);
        await expectUncovered(session, MARATHON_PANEL, size, label);
        await showResults(SINGLE_RUN);
        expect(shownTexts(world, `result${button}`).length === ONE_SCORE, `the results are ${label}`);
        await expectUncovered(session, RESULTS_PANEL, size, label);
    };
    site.post = unreachable;
    expect(await driver.startLevelFromTitle(FIRST_LEVEL), "a level starts");
    for (const key of [{group: "level", board: config.levels[LAST_LEVEL].id}, {group: "level", board: firstLevel.id}, {group: "marathon", board: "world-1"}]) leaderboards.submit(key, RUN_MS, RUN_DETAILS);
    await checkBothResults("EnterName", "EnterName", "asking for a name");
    await takePlayerName(world, LONGEST_NAME);
    await checkBothResults("Online", "Online", "not sent");
    driver.click(driver.button(MarbleMenuAction.LevelSelect), PointerKind.Touch);
    expect(await driver.titleLoaded() && driver.openFrontPage(), "back on the title");
    await choose(session, MarbleMenuAction.OpenRecords);
    await expectUncovered(session, RECORDS_PANEL, size, "this device");
    driver.click(driver.button(MarbleMenuAction.ShowOnlineRecords), PointerKind.Touch);
    await settle(session);
    site.list = unreachable;
    driver.click(driver.button(MarbleMenuAction.ShowOnlineRecords), PointerKind.Touch);
    await settle(session);
    expect(rowTexts(session).length === TEN_ROWS + ONE_SCORE && shownTexts(world, "onlineRecordsStatus").length === ONE_SCORE && shownTexts(world, "onlineRecordsUnsent").length === ONE_SCORE, "the list is as full as it gets");
    await expectUncovered(session, RECORDS_PANEL, size, "online");
    await turnPage(session, Key.Right);
    expect(shownTexts(world, "onlineRecordsMessageStatus").length === ONE_SCORE, "a list never seen says so in the middle");
    await expectUncovered(session, RECORDS_PANEL, size, "online without a list");
    world.stop();
}

async function main(): Promise<void> {
    await checkLevelIsSentOnce();
    await checkMarathonIsSent();
    await checkAttractSendsNothing();
    await checkNothingOffered("no site", undefined);
    const plainHost = siteThatKeepsScores();
    plainHost.offer = text("", NOT_FOUND);
    await checkNothingOffered("a site without leaderboards", plainHost);
    await checkNameFromResults();
    await checkOnlineView();
    await checkOwnRowAndTabColors();
    await checkNameFromRecords();
    await checkOtherDevices();
    for (const [label, size] of SCREENS) await checkFit(label, size);
    for (const phone of PHONE_SCREENS) await checkPhone(phone);
    finishMarbleTest("marble online records");
}

void main();

import {Key} from "../../../src/engine/input";
import {UiScreenFit} from "../../../src/engine/ui";
import {MarbleMarathon, MarbleMedal, MarblePhase, MarbleRecord} from "../../../demo/marble/generated/resources";
import {EVERY_SET} from "../../../demo/marble/scripts/marathonCourses";
import {MarbleMenuAction} from "../../../demo/marble/scripts/menuComponents";
import {marbleProgressOf} from "../../../demo/marble/scripts/progress";
import {UNKNOWN_RUN} from "../../../demo/marble/scripts/rankedRuns";
import {shownTexts} from "../../support/onlineScores";
import {PHONE_SCREENS} from "../../support/phoneScreens";
import type {PhoneScreen} from "../../support/phoneScreens";
import {cutTexts, overflowText, panelShown, partsOutside, problemsBesideCoveredEdges} from "../../support/uiPanels";
import type {ScreenUnits} from "../../support/uiPanels";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {PIXEL_SCREEN, progressStore, record, startPixelsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";

const SMALLEST_SCREEN = {columns: 80, rows: 28};
const SMALLEST_FITTED_SCALE = 1;
const MAX_OPENING_FRAMES = 60;
const LAYOUT_FRAMES = 5;
const LEVEL_COUNT = 24;
const FIRST_LEVEL = 0;
const LAST_LEVEL = LEVEL_COUNT - 1;
const BUMPER_ALLEY_LEVEL = 5;
const RUN_MS = 3_599_900;
const EARLIER_BEST_MS = 31200;
const MARATHON_MS = 21_599_900;
const MARATHON_FALLS = 99_999;
const MARATHON_GEMS = 72;
const INTERSTITIAL_MS = 60000;
const CLEARED_MS = 30000;
const FALLS = 9999;
const GEMS = 3;
const THIRD_PLACE = 2;

type PanelCheck = (session: MarbleSession, panelName: string) => void;

function expectFits(session: MarbleSession, panelName: string): void {
    const {world} = session;
    waitForPanel(session, panelName);
    const outside = partsOutside(world, panelName, SMALLEST_SCREEN);
    expect(panelShown(world, panelName) && outside.length === 0, `${panelName} keeps every part inside itself and ${SMALLEST_SCREEN.columns}x${SMALLEST_SCREEN.rows} (${overflowText(outside)})`);
    expectWholeTexts(session, panelName);
}

function expectWholeTexts({world}: MarbleSession, panelName: string): void {
    const cut = cutTexts(world, panelName);
    expect(cut.length === 0, `${panelName} shows every text whole (${cut.join("; ")})`);
}

function uncoveredOn(screen: ScreenUnits): PanelCheck {
    return (session, panelName) => {
        waitForPanel(session, panelName);
        const problems = problemsBesideCoveredEdges(session.world, panelName, screen);
        expect(problems.length === 0, `${panelName} stays clear of the covered edges (${problems})`);
        expectWholeTexts(session, panelName);
    };
}

function waitForPanel({driver, world}: MarbleSession, panelName: string): void {
    for (let frame = 0; frame < MAX_OPENING_FRAMES && !panelShown(world, panelName); frame++) driver.step();
    driver.step(LAYOUT_FRAMES);
}

function open(session: MarbleSession, action: MarbleMenuAction): void {
    session.driver.focusButton(action);
    session.driver.tap(Key.Enter);
    session.driver.settleMenu();
}

function back(session: MarbleSession): void {
    session.driver.press(Key.Escape);
    session.driver.settleMenu();
}

async function checkTitlePanels(session: MarbleSession, check: PanelCheck): Promise<void> {
    expect(await session.driver.titleLoaded(), "the title opens");
    check(session, "titlePanel");
    check(session, "frontPage");
    open(session, MarbleMenuAction.OpenLevels);
    check(session, "levelsPage");
    back(session);
    for (const [action, panel] of [
        [MarbleMenuAction.OpenRecords, "recordsPanel"],
        [MarbleMenuAction.OpenStats, "statsPanel"],
        [MarbleMenuAction.OpenMarathons, "marathonChoicePanel"],
        [MarbleMenuAction.OpenEnding, "endingPanel"],
        [MarbleMenuAction.OpenSettings, "settingsPanel"],
    ] as const) {
        open(session, action);
        check(session, panel);
        if (action !== MarbleMenuAction.OpenSettings) back(session);
    }
    open(session, MarbleMenuAction.ResetProgress);
    check(session, "resetConfirmPanel");
    back(session);
    back(session);
}

async function checkLevelPanels(session: MarbleSession, check: PanelCheck): Promise<void> {
    const {driver, world} = session;
    expect(await driver.startLevelFromTitle(FIRST_LEVEL), "the first level starts");
    driver.press(Key.Escape);
    check(session, "pausePanel");
    back(session);
    const state = driver.state, marathon = world.resources.get(MarbleMarathon);
    const win = (levelIndex: number): void => {
        Object.assign(state, {phase: MarblePhase.Won, celebrationRemainingMs: 0, levelIndex, elapsedMs: RUN_MS, previousBestMs: EARLIER_BEST_MS, falls: FALLS, gems: GEMS, medal: MarbleMedal.Silver, record: MarbleRecord.NewBest, rank: THIRD_PLACE});
    };
    win(LAST_LEVEL);
    check(session, "resultsPanel");
    state.phase = MarblePhase.Playing;
    driver.settleMenu();
    marbleProgressOf(world).data.marathonRuns = [{timeMs: MARATHON_MS, falls: MARATHON_FALLS, gems: MARATHON_GEMS, run: UNKNOWN_RUN, splitsMs: driver.config.levels.map(() => CLEARED_MS)}];
    Object.assign(marathon, {active: true, setIndex: EVERY_SET, levelsDone: BUMPER_ALLEY_LEVEL, finishedMs: MARATHON_MS, finishedFalls: MARATHON_FALLS, finishedGems: MARATHON_GEMS, interstitialRemainingMs: INTERSTITIAL_MS, rank: THIRD_PLACE});
    win(BUMPER_ALLEY_LEVEL);
    check(session, "marathonInterstitialPanel");
    expect(shownTexts(world, "marathonBestSplit").length > 0, "it compares with the best marathon");
    state.phase = MarblePhase.Playing;
    driver.settleMenu();
    marathon.levelsDone = LEVEL_COUNT;
    win(FIRST_LEVEL);
    check(session, "marathonResultsPanel");
}

async function startWithEverything(screen: ScreenUnits, phoneOrNone?: PhoneScreen): Promise<MarbleSession> {
    const config = (await import("../../../demo/marble/assets/config.asset.json")).default.fields;
    const levels = config.levels.map(level => record(level.id, CLEARED_MS, FALLS, MarbleMedal.Silver, GEMS));
    return startPixelsMarble(progressStore(levels, config.levels.map(level => level.id)), screen, undefined, phoneOrNone?.covered);
}

async function checkSmallestLayout(): Promise<void> {
    log("--- every panel fits the smallest layout");
    const session = await startWithEverything(SMALLEST_SCREEN), {world} = session;
    await checkTitlePanels(session, expectFits);
    expect(world.resources.get(UiScreenFit).fittedScale === SMALLEST_FITTED_SCALE, "it is the smallest unshrunk layout");
    await checkLevelPanels(session, expectFits);
    world.stop();
}

async function checkPhone(phone: PhoneScreen): Promise<void> {
    log(`--- every panel stays clear of the covered edges of ${phone.label}`);
    const screen = {columns: phone.widthPx / PIXEL_SCREEN.cellWidthPx, rows: phone.heightPx / PIXEL_SCREEN.cellHeightPx};
    const session = await startWithEverything(screen, phone), check = uncoveredOn(screen);
    if (phone.hasTouchControls) session.driver.connectTouchControls();
    await checkTitlePanels(session, check);
    await checkLevelPanels(session, check);
    session.world.stop();
}

async function main(): Promise<void> {
    await checkSmallestLayout();
    for (const phone of PHONE_SCREENS) await checkPhone(phone);
    finishMarbleTest("marble panel fit");
}

void main();

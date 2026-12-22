import type {DebugWorld} from "../../../src/engine/core";
import {Key} from "../../../src/engine/input";
import {MemorySaveDataStore, saveDocumentText} from "../../../src/engine/saveData";
import {formatHudText, UiFocus} from "../../../src/engine/ui";
import {MarbleMarathon, MarbleMedal, MarblePhase} from "../../../demo/marble/generated/config";
import type {MarbleConfig} from "../../../demo/marble/generated/config";
import {LEVEL_NUMBER_OFFSET, secondsText} from "../../../demo/marble/scripts/levels";
import {runningFalls, runningTotalMs} from "../../../demo/marble/scripts/marathon";
import {MarbleMenuAction, TitlePage} from "../../../demo/marble/scripts/menuComponents";
import {marbleProgressOf, medalFor} from "../../../demo/marble/scripts/progress";
import {noProgress, PROGRESS_DOCUMENT} from "../../../demo/marble/scripts/saveDocument";
import type {LevelRecord} from "../../../demo/marble/scripts/saveDocument";
import type {MarathonRun} from "../../../demo/marble/scripts/rankedRuns";
import {FRAME_MS} from "../../support/marble/driver";
import type {MarbleDriver} from "../../support/marble/driver";
import {PLAYS_BY_LEVEL} from "../../support/marble/levelPlays";
import {fitsScreen, panelArea} from "../../support/marble/panels";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {CELLS_SIZE, progressStore, record, startCellsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";

const SLOW_LEVEL_MS = 99000;
const SLOW_SPLIT_MS = 100000;
const SEEDED_RUN = 1;
const SEEDED_FALLS = 9;
const NO_GEMS = 0;
const NO_FALLS = 0;
const NO_MS = 0;
const NO_MARATHONS = 0;
const FIRST_PLACE = 0;
const SECOND_PLACE = 1;
const TWO_RUNS = 2;
const FIRST_LEVEL = 0;
const LANES_LEVEL = 1;
const NO_SKIPPED_LEVEL = -1;
const ROLL_FRAMES = 60;
const AUTO_ADVANCE_SLACK_FRAMES = 30;
const DENIED_FILE = "menuDenied.wav";
const INTERSTITIAL_PANEL = "marathonInterstitialPanel";
const RESULTS_PANEL = "marathonResultsPanel";
const ABANDON_QUESTION = "Abandon the marathon?";
const ROLL_KEYS: readonly Key[] = [Key.W, Key.D];
const NO_KEYS: readonly Key[] = [];

interface SavedDocument {
    readonly data: {
        readonly levels: Record<string, LevelRecord>;
        readonly ghosts: Record<string, {readonly durationMs: number}>;
        readonly marathon: {readonly topRuns: readonly MarathonRun[]};
        readonly stats: {readonly marathonsFinished: number};
    };
}

function levelIds(config: MarbleConfig): string[] {
    return config.levels.map(level => level.id);
}

function slowRecords(config: MarbleConfig, skippedLevelOrNone: number = NO_SKIPPED_LEVEL): ReturnType<typeof record>[] {
    return config.levels.filter((_, index) => index !== skippedLevelOrNone).map(level => record(level.id, SLOW_LEVEL_MS, NO_FALLS, MarbleMedal.None, NO_GEMS));
}

function seededMarathonStore(config: MarbleConfig): MemorySaveDataStore {
    const levels = slowRecords(config);
    const records = new Map(levels.map(level => [level.id, {bestTimeMs: level.bestTimeMs, fewestFalls: level.fewestFalls, bestMedal: level.bestMedal, mostGems: level.mostGems, topRuns: level.topRuns}]));
    const splitsMs = config.levels.map((_, index) => (index + LEVEL_NUMBER_OFFSET) * SLOW_SPLIT_MS);
    const slowRun: MarathonRun = {timeMs: splitsMs[splitsMs.length - 1], falls: SEEDED_FALLS, gems: NO_GEMS, run: SEEDED_RUN, splitsMs};
    const data = {...noProgress(), records, unlocked: new Set(levelIds(config)), marathonRuns: [slowRun]};
    data.stats.marathonsFinished = SEEDED_RUN;
    return new MemorySaveDataStore([[PROGRESS_DOCUMENT.key, saveDocumentText(PROGRESS_DOCUMENT.version, PROGRESS_DOCUMENT.write!(data))]]);
}

function marathonOf(world: DebugWorld): MarbleMarathon {
    return world.resources.get(MarbleMarathon);
}

function focus(session: MarbleSession, action: MarbleMenuAction): void {
    session.world.resources.get(UiFocus).focus(session.driver.button(action));
    session.driver.step();
}

async function savedDocument(session: MarbleSession, store: MemorySaveDataStore): Promise<SavedDocument | undefined> {
    await session.saveData.flush();
    const text = store.texts.get(PROGRESS_DOCUMENT.key);
    return text === undefined ? undefined : JSON.parse(text) as SavedDocument;
}

async function startMarathonFromTitle(session: MarbleSession): Promise<boolean> {
    const {driver} = session;
    if (!await driver.titleLoaded()) return false;
    focus(session, MarbleMenuAction.StartMarathon);
    driver.press(Key.Enter);
    return await driver.levelLoaded() && marathonOf(session.world).active;
}

function totalMatchesClocks(session: MarbleSession, finishedClocksMs: number): boolean {
    const {driver} = session, marathon = marathonOf(session.world);
    return Math.abs(runningTotalMs(marathon, driver.state) - (finishedClocksMs + driver.state.elapsedMs)) <= FRAME_MS;
}

async function checkLock(): Promise<void> {
    log("--- the marathon stays locked until every level is cleared once");
    const probe = await startCellsMarble(new MemorySaveDataStore());
    const config = probe.driver.config;
    probe.world.stop();
    const lastLevel = config.levels.length - LEVEL_NUMBER_OFFSET;
    const store = progressStore(slowRecords(config, lastLevel), levelIds(config).slice(LANES_LEVEL));
    const session = await startCellsMarble(store), {driver} = session, texts = config.marathon.texts, count = config.levels.length;
    expect(await driver.titleLoaded(), "the title opens with one level left to clear");
    focus(session, MarbleMenuAction.StartMarathon);
    const lockedText = formatHudText(texts.lockedDetailText, {cleared: count - LEVEL_NUMBER_OFFSET, count});
    expect(driver.focusedButton()?.action === MarbleMenuAction.StartMarathon && session.screen().includes(lockedText), `the locked marathon can be focused and says why ("${lockedText}")`);
    const deniedBefore = session.hostCommands.playsOf(DENIED_FILE).length;
    driver.press(Key.Enter);
    driver.settleMenu();
    expect(driver.onTitle && !marathonOf(session.world).active && session.hostCommands.playsOf(DENIED_FILE).length > deniedBefore, "Enter on the locked marathon is refused with the denied sound");
    expect(await driver.startLevelFromTitle(lastLevel) && PLAYS_BY_LEVEL[lastLevel](driver), "the bot clears the last level");
    driver.release();
    driver.awaitResults();
    focus(session, MarbleMenuAction.LevelSelect);
    driver.press(Key.Enter);
    expect(await driver.titleLoaded() && driver.titlePage() === TitlePage.Levels, "Level select returns to the Levels page");
    expect(driver.openFrontPage(), "Esc goes back to the front page");
    focus(session, MarbleMenuAction.StartMarathon);
    expect(session.screen().includes(formatHudText(texts.detailText, {count})), "the marathon unlocks once every level is cleared");
    session.world.stop();
}

function checkInterstitial(session: MarbleSession, levelIndex: number, levelMs: number, totalMs: number, falls: number): void {
    const {driver, world} = session, config = driver.config, texts = config.marathon.texts, label = `after level ${levelIndex + LEVEL_NUMBER_OFFSET}`;
    const text = session.screen();
    expect(fitsScreen(panelArea(world, INTERSTITIAL_PANEL), CELLS_SIZE.columns, CELLS_SIZE.rows), `${label} the interstitial fits 80x24`);
    expect(text.includes(formatHudText(texts.levelDoneText, {number: levelIndex + LEVEL_NUMBER_OFFSET, name: config.levels[levelIndex].name})), `${label} the interstitial names the level`);
    expect(text.includes(formatHudText(texts.levelRunText, {time: secondsText(levelMs), falls: driver.state.falls})), `${label} the interstitial shows the level time ${secondsText(levelMs)} s`);
    expect(text.includes(formatHudText(texts.totalText, {time: secondsText(totalMs), falls})), `${label} the interstitial shows the running total ${secondsText(totalMs)} s`);
    const bestMs = (levelIndex + LEVEL_NUMBER_OFFSET) * SLOW_SPLIT_MS;
    const split = formatHudText(config.ghostRace.aheadText, {time: secondsText(bestMs - totalMs)});
    expect(text.includes(formatHudText(texts.bestSplitText, {time: secondsText(bestMs), split})), `${label} the interstitial compares with the best marathon's split (${split})`);
    expect(text.includes(config.levels[levelIndex + LEVEL_NUMBER_OFFSET].name) && driver.focusedButton()?.action === MarbleMenuAction.ContinueMarathon, `${label} the interstitial names the next level and focuses Continue`);
    expect(text.includes(config.results.newBestText), `${label} the interstitial says the level time is a new best`);
}

function advanceByTimer(session: MarbleSession): boolean {
    const {driver} = session, waitFrames = Math.ceil(driver.config.marathon.interstitialMs / FRAME_MS) + AUTO_ADVANCE_SLACK_FRAMES;
    for (let frame = 0; frame < waitFrames && driver.state.phase === MarblePhase.Won; frame++) driver.step();
    return driver.state.phase !== MarblePhase.Won;
}

async function checkFullMarathon(): Promise<void> {
    log("--- the bot plays every level back to back on one clock");
    const probe = await startCellsMarble(new MemorySaveDataStore());
    const config = probe.driver.config;
    probe.world.stop();
    const store = seededMarathonStore(config);
    const session = await startCellsMarble(store), {driver, world} = session, texts = config.marathon.texts;
    expect(await startMarathonFromTitle(session), "Marathon on the title starts the first level");
    const clocksMs: number[] = [];
    let finishedMs = NO_MS, finishedFalls = NO_FALLS, alwaysMatched = true;
    for (let index = 0; index < config.levels.length; index++) {
        const label = `marathon level ${index + LEVEL_NUMBER_OFFSET}`;
        expect(driver.state.levelIndex === index && driver.state.elapsedMs === NO_MS, `${label} starts on a stopped level clock`);
        const hud = formatHudText(texts.hudText, {level: index + LEVEL_NUMBER_OFFSET, count: config.levels.length, time: secondsText(finishedMs), falls: finishedFalls});
        driver.step();
        expect(session.screen().includes(hud), `${label} shows the running total on the HUD ("${hud}")`);
        const followed = PLAYS_BY_LEVEL[index](driver);
        alwaysMatched = alwaysMatched && totalMatchesClocks(session, finishedMs);
        driver.release();
        expect(followed && driver.won, `the bot clears ${label} (${secondsText(driver.state.elapsedMs)} s)`);
        clocksMs.push(driver.state.elapsedMs);
        finishedMs += driver.state.elapsedMs;
        finishedFalls += driver.state.falls;
        const marathon = marathonOf(world);
        expect(Math.abs(runningTotalMs(marathon, driver.state) - finishedMs) <= FRAME_MS && runningFalls(marathon, driver.state) === finishedFalls,
            `${label}: the running total ${secondsText(runningTotalMs(marathon, driver.state))} s equals the sum of the level clocks ${secondsText(finishedMs)} s`);
        driver.awaitResults();
        if (index + LEVEL_NUMBER_OFFSET === config.levels.length) break;
        checkInterstitial(session, index, driver.state.elapsedMs, finishedMs, finishedFalls);
        if (index === FIRST_LEVEL) expect(advanceByTimer(session), "the first interstitial moves on by itself after its delay");
        else driver.press(Key.Enter);
        expect(await driver.levelLoaded(), `the level after ${label} starts`);
    }
    expect(alwaysMatched, "the running total equalled the finished level clocks plus the level clock at every goal");

    log("--- the marathon results show the total, a medal and a new best, and save the run");
    const text = session.screen(), medal = medalFor(config.marathon.medalTimes, finishedMs);
    expect(fitsScreen(panelArea(world, RESULTS_PANEL), CELLS_SIZE.columns, CELLS_SIZE.rows) && text.includes(texts.finishedText), "the marathon results fit 80x24");
    expect(text.includes(formatHudText(texts.totalText, {time: secondsText(finishedMs), falls: finishedFalls})), `the results show the total ${secondsText(finishedMs)} s and falls`);
    expect(text.includes(`${config.medalNames[medal]}`) && text.includes(config.results.newBestText), `the results award the ${medal} medal for the total and say New best!`);
    expect(driver.focusedButton()?.action === MarbleMenuAction.LevelSelect, "the results focus Level select");
    const saved = await savedDocument(session, store);
    const runs = saved?.data.marathon.topRuns ?? [];
    expect(runs.length === TWO_RUNS && runs[FIRST_PLACE].timeMs === finishedMs && runs[SECOND_PLACE].run === SEEDED_RUN, `the save keeps the new best total first in the top runs (${runs.map(run => secondsText(run.timeMs)).join(", ")})`);
    let cumulativeMs = NO_MS;
    const splitsMatch = clocksMs.every((clockMs, index) => {
        cumulativeMs += clockMs;
        return runs[FIRST_PLACE]?.splitsMs[index] === cumulativeMs;
    });
    expect(splitsMatch, "the saved splits are the running totals at each goal");
    expect(saved?.data.stats.marathonsFinished === SEEDED_RUN + LEVEL_NUMBER_OFFSET, `the stats count the finished marathon (${saved?.data.stats.marathonsFinished})`);
    const levelBestsUpdated = config.levels.every((level, index) => saved?.data.levels[level.id]?.bestTimeMs === clocksMs[index] && saved.data.levels[level.id].topRuns[FIRST_PLACE].timeMs === clocksMs[index]);
    expect(levelBestsUpdated, "every level's best time and top run come from the marathon");
    const ghostsUpdated = config.levels.every((level, index) => saved?.data.ghosts[level.id]?.durationMs === clocksMs[index]);
    expect(ghostsUpdated, "every level's race ghost comes from the marathon");
    driver.press(Key.Enter);
    expect(await driver.titleLoaded() && !marathonOf(world).active, "Level select ends the marathon on the title");
    expect(driver.titlePage() === TitlePage.Front && driver.focusedButton()?.action === MarbleMenuAction.StartMarathon, `the title comes back on the front page with Marathon focused (${driver.focusedButton()?.action})`);
    expect(session.screen().includes(formatHudText(texts.bestDetailText, {count: config.levels.length, time: secondsText(finishedMs)})), "the title shows the best marathon total");
    session.world.stop();
}

async function rollUntilClockRuns(driver: MarbleDriver): Promise<boolean> {
    driver.hold(ROLL_KEYS);
    driver.step(ROLL_FRAMES);
    driver.hold(NO_KEYS);
    return driver.state.elapsedMs > NO_MS;
}

async function checkPauseRestartAndAbandon(): Promise<void> {
    log("--- pause restarts the whole marathon and abandons it only after a confirm");
    const probe = await startCellsMarble(new MemorySaveDataStore());
    const config = probe.driver.config;
    probe.world.stop();
    const store = progressStore(slowRecords(config), levelIds(config).slice(LANES_LEVEL));
    const session = await startCellsMarble(store), {driver, world} = session;
    expect(await startMarathonFromTitle(session), "the marathon starts");
    expect(PLAYS_BY_LEVEL[FIRST_LEVEL](driver), "the bot clears the first marathon level");
    driver.release();
    driver.awaitResults();
    driver.press(Key.Enter);
    expect(await driver.levelLoaded() && driver.state.levelIndex === LANES_LEVEL && marathonOf(world).levelsDone === LANES_LEVEL, "the marathon moves on to the second level");
    expect(await rollUntilClockRuns(driver), "the second level's clock runs");
    driver.press(Key.Escape);
    driver.settleMenu();
    expect(driver.state.paused && session.screen().includes(config.marathon.texts.restartLabel), "the pause menu offers to restart the marathon");
    focus(session, MarbleMenuAction.RestartLevel);
    driver.press(Key.Enter);
    const marathon = marathonOf(world);
    expect(await driver.levelLoaded() && driver.state.levelIndex === FIRST_LEVEL && marathon.active && marathon.levelsDone === FIRST_LEVEL && marathon.finishedMs === NO_MS,
        `Restart goes back to the first level with a fresh total (${marathon.levelsDone} done, ${marathon.finishedMs} ms)`);
    expect(await rollUntilClockRuns(driver), "the restarted first level's clock runs");
    driver.press(Key.R);
    expect(await driver.levelLoaded() && driver.state.levelIndex === FIRST_LEVEL && driver.state.elapsedMs === NO_MS && marathonOf(world).active, "R restarts the marathon too");

    driver.press(Key.Escape);
    driver.settleMenu();
    focus(session, MarbleMenuAction.LevelSelect);
    driver.press(Key.Enter);
    driver.settleMenu();
    expect(session.screen().includes(ABANDON_QUESTION) && driver.state.paused && driver.state.phase === MarblePhase.Playing, "Level select asks before abandoning the marathon");
    expect(driver.focusedButton()?.action === MarbleMenuAction.CancelAbandon, "the question focuses Keep going");
    driver.press(Key.Escape);
    driver.settleMenu();
    expect(!session.screen().includes(ABANDON_QUESTION) && driver.state.paused && driver.focusedButton()?.action === MarbleMenuAction.LevelSelect, "Esc keeps the marathon and returns to the pause menu");
    driver.press(Key.Enter);
    driver.settleMenu();
    focus(session, MarbleMenuAction.ConfirmAbandon);
    driver.press(Key.Enter);
    expect(await driver.titleLoaded() && !marathonOf(world).active, "Abandon returns to the title and ends the marathon");
    expect(driver.titlePage() === TitlePage.Front && driver.focusedButton()?.action === MarbleMenuAction.StartMarathon, `the title comes back on the front page with Marathon focused (${driver.focusedButton()?.action})`);
    expect(marbleProgressOf(world).data.marathonRuns.length === NO_MARATHONS && marbleProgressOf(world).data.stats.marathonsFinished === NO_MARATHONS, "an abandoned marathon saves no total");
    session.world.stop();
}

async function main(): Promise<void> {
    await checkLock();
    await checkFullMarathon();
    await checkPauseRestartAndAbandon();
    finishMarbleTest("marble marathon");
}

void main();

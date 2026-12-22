import type {DebugWorld} from "../../../src/engine/core";
import {Key} from "../../../src/engine/input";
import {MemorySaveDataStore, saveDocumentText} from "../../../src/engine/saveData";
import {formatHudText, UiFocus} from "../../../src/engine/ui";
import {MarbleMarathon, MarbleMedal, MarblePhase} from "../../../demo/marble/generated/config";
import type {MarbleConfig} from "../../../demo/marble/generated/config";
import {LEVEL_NUMBER_OFFSET, secondsText} from "../../../demo/marble/scripts/levels";
import {runningFalls, runningTotalMs} from "../../../demo/marble/scripts/marathon";
import {EVERY_SET, marathonFirstLevel, marathonGemCount, marathonLevelCount, marathonMedalTimes, marathonRunsOf, marathonSets} from "../../../demo/marble/scripts/marathonCourses";
import {MarbleMenuAction, TitlePage} from "../../../demo/marble/scripts/menuComponents";
import {marbleProgressOf, medalFor} from "../../../demo/marble/scripts/progress";
import {noProgress, PROGRESS_DOCUMENT} from "../../../demo/marble/scripts/saveDocument";
import type {LevelRecord, MarbleProgressData} from "../../../demo/marble/scripts/saveDocument";
import type {MarathonRun} from "../../../demo/marble/scripts/rankedRuns";
import {FRAME_MS} from "../../support/marble/driver";
import type {MarbleDriver} from "../../support/marble/driver";
import {PLAYS_BY_LEVEL} from "../../support/marble/levelPlays";
import {fitsScreen, panelArea} from "../../support/marble/panels";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {CELLS_SIZE, progressStore, record, startCellsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";

const SLOW_LEVEL_MS = 99000;
const SLOW_SPLIT_MS = 60000;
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
const INTERSTITIAL_PANEL = "marathonInterstitialPanel";
const RESULTS_PANEL = "marathonResultsPanel";
const ABANDON_QUESTION = "Abandon the marathon?";
const ROLL_KEYS: readonly Key[] = [Key.W, Key.D];
const SECOND_WORLD = 1;
const THIRD_WORLD = 2;
const FOURTH_WORLD = 3;
const MEDAL_ROUNDING_MS = 5000;
const PERCENT = 100;
const GOLD_PERCENT = 104;
const SILVER_PERCENT = 105;
const BRONZE_PERCENT = 103;
const NO_KEYS: readonly Key[] = [];

interface SavedDocument {
    readonly data: {
        readonly levels: Record<string, LevelRecord>;
        readonly ghosts: Record<string, {readonly durationMs: number}>;
        readonly marathon: {readonly topRuns: readonly MarathonRun[]; readonly levelSets?: readonly {readonly levels: readonly string[]; readonly topRuns: readonly MarathonRun[]}[]};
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

function press(session: MarbleSession, key: Key): void {
    session.driver.press(key);
    session.driver.settleMenu();
}

async function marbleConfig(): Promise<MarbleConfig> {
    const probe = await startCellsMarble(new MemorySaveDataStore());
    probe.world.stop();
    return probe.driver.config;
}

function totalMatchesClocks(session: MarbleSession, finishedClocksMs: number): boolean {
    const {driver} = session, marathon = marathonOf(session.world);
    return Math.abs(runningTotalMs(driver.config, marathon, driver.state) - (finishedClocksMs + driver.state.elapsedMs)) <= FRAME_MS;
}

async function checkFullMarathonLock(): Promise<void> {
    log("--- the full marathon stays locked until every level is cleared once");
    const config = await marbleConfig(), lastLevel = config.levels.length - LEVEL_NUMBER_OFFSET, count = config.levels.length, texts = config.marathon.texts;
    const session = await startCellsMarble(progressStore(slowRecords(config, lastLevel), levelIds(config).slice(LANES_LEVEL))), {driver} = session;
    expect(await driver.titleLoaded() && driver.openMarathonChoice(), "with one level left to clear the choice opens");
    const lockedText = formatHudText(texts.lockedRowText, {goal: texts.everyLevelGoal, cleared: count - LEVEL_NUMBER_OFFSET, count});
    expect(driver.isDisabled(driver.marathonRow(EVERY_SET)) && session.screen().includes(lockedText), `the full marathon is locked and says why ("${lockedText}")`);
    press(session, Key.Escape);
    expect(await driver.startLevelFromTitle(lastLevel) && PLAYS_BY_LEVEL[lastLevel](driver), "the bot clears the last level");
    driver.release();
    driver.awaitResults();
    focus(session, MarbleMenuAction.LevelSelect);
    driver.press(Key.Enter);
    expect(await driver.titleLoaded() && driver.titlePage() === TitlePage.Levels, "Level select returns to the Levels page");
    expect(driver.openFrontPage() && driver.openMarathonChoice(), "the choice opens from the front page again");
    expect(!driver.isDisabled(driver.marathonRow(EVERY_SET)) && !session.screen().includes(lockedText), "the full marathon unlocks once every level is cleared");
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
    const config = await marbleConfig();
    const store = seededMarathonStore(config);
    const session = await startCellsMarble(store), {driver, world} = session, texts = config.marathon.texts;
    expect(await driver.startMarathonFromTitle(EVERY_SET), "Marathon on the title starts the first level");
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
        expect(Math.abs(runningTotalMs(driver.config, marathon, driver.state) - finishedMs) <= FRAME_MS && runningFalls(driver.config, marathon, driver.state) === finishedFalls,
            `${label}: the running total ${secondsText(runningTotalMs(driver.config, marathon, driver.state))} s equals the sum of the level clocks ${secondsText(finishedMs)} s`);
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
    expect(fitsScreen(panelArea(world, RESULTS_PANEL), CELLS_SIZE.columns, CELLS_SIZE.rows) && text.includes(formatHudText(texts.finishedText, {name: texts.everySetName})), "the marathon results fit 80x24");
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
    expect(driver.titlePage() === TitlePage.Front && driver.focusedButton()?.action === MarbleMenuAction.OpenMarathons, `the title comes back on the front page with Marathon focused (${driver.focusedButton()?.action})`);
    expect(driver.openMarathonChoice() && session.screen().includes(`${secondsText(finishedMs)} s`), "the choice shows the best full marathon total");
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
    const config = await marbleConfig();
    const store = progressStore(slowRecords(config), levelIds(config).slice(LANES_LEVEL));
    const session = await startCellsMarble(store), {driver, world} = session;
    expect(await driver.startMarathonFromTitle(EVERY_SET), "the marathon starts");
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
    expect(driver.titlePage() === TitlePage.Front && driver.focusedButton()?.action === MarbleMenuAction.OpenMarathons, `the title comes back on the front page with Marathon focused (${driver.focusedButton()?.action})`);
    expect(marbleProgressOf(world).data.marathonRuns.length === NO_MARATHONS && marbleProgressOf(world).data.stats.marathonsFinished === NO_MARATHONS, "an abandoned marathon saves no total");
    session.world.stop();
}

function roundedUpMs(levelTimesMs: readonly number[], percent: number): number {
    const totalMs = levelTimesMs.reduce((total, timeMs) => total + timeMs, NO_MS);
    return Math.ceil(totalMs * percent / (PERCENT * MEDAL_ROUNDING_MS)) * MEDAL_ROUNDING_MS;
}

async function checkMedalTimes(): Promise<void> {
    log("--- every marathon's medal times are its levels' times plus the same slack, rounded up to 5 s");
    const config = await marbleConfig();
    for (const setIndex of marathonSets(config)) {
        const first = marathonFirstLevel(config, setIndex), times = config.levels.slice(first, first + marathonLevelCount(config, setIndex)).map(level => level.medalTimes), medals = marathonMedalTimes(config, setIndex);
        const goldMs = roundedUpMs(times.map(time => time.goldMs), GOLD_PERCENT), silverMs = roundedUpMs(times.map(time => time.silverMs), SILVER_PERCENT), bronzeMs = roundedUpMs(times.map(time => time.bronzeMs), BRONZE_PERCENT);
        expect(medals.goldMs === goldMs && medals.silverMs === silverMs && medals.bronzeMs === bronzeMs, `marathon ${setIndex} follows the rule (${medals.goldMs}/${goldMs}, ${medals.silverMs}/${silverMs}, ${medals.bronzeMs}/${bronzeMs})`);
    }
}

async function clearMarathonLevel(session: MarbleSession, levelIndex: number): Promise<number> {
    const {driver} = session;
    expect(driver.state.levelIndex === levelIndex && PLAYS_BY_LEVEL[levelIndex](driver) && driver.won, `the bot clears ${driver.config.levels[levelIndex].name} in the marathon`);
    driver.release();
    driver.awaitResults();
    return driver.state.elapsedMs;
}

async function checkWorldMarathon(): Promise<void> {
    log("--- a world's marathon runs over that world only and keeps its own runs");
    const config = await marbleConfig(), store = seededMarathonStore(config), texts = config.marathon.texts;
    const session = await startCellsMarble(store), {driver, world} = session;
    const first = marathonFirstLevel(config, SECOND_WORLD), count = marathonLevelCount(config, SECOND_WORLD), {name} = config.levelSets[SECOND_WORLD];
    expect(await driver.startMarathonFromTitle(SECOND_WORLD) && driver.state.levelIndex === first, `${name}'s row starts its first level`);
    expect(await rollUntilClockRuns(driver), "the clock runs");
    driver.press(Key.R);
    expect(await driver.levelLoaded() && driver.state.levelIndex === first && marathonOf(world).setIndex === SECOND_WORLD && marathonOf(world).active, "R restarts the same world's marathon");
    let totalMs = NO_MS;
    for (let slot = NO_MS; slot < count; slot++) {
        driver.step();
        const hud = `Marathon ${slot + LEVEL_NUMBER_OFFSET}/${count}   Total ${secondsText(totalMs)} s`;
        expect(session.screen().includes(hud), `the HUD counts the world's levels ("${hud}")`);
        totalMs += await clearMarathonLevel(session, first + slot);
        if (slot + LEVEL_NUMBER_OFFSET === count) break;
        const text = session.screen(), next = config.levels[first + slot + LEVEL_NUMBER_OFFSET].name;
        expect(text.includes(`Next: ${next}`) && !text.includes("Best marathon here"), `the interstitial names ${next} and takes no split from the full marathon`);
        driver.press(Key.Enter);
        expect(await driver.levelLoaded(), `${next} starts`);
    }
    const text = session.screen(), medal = medalFor(marathonMedalTimes(config, SECOND_WORLD), totalMs);
    expect(text.includes(formatHudText(texts.finishedText, {name})) && fitsScreen(panelArea(world, RESULTS_PANEL), CELLS_SIZE.columns, CELLS_SIZE.rows), "the results name the world and fit 80x24");
    expect(text.includes(`${secondsText(totalMs)} s`) && text.includes(config.medalNames[medal]) && text.includes(texts.firstFinishText) && text.includes(`/${marathonGemCount(config, SECOND_WORLD)}`), `they show its total, ${medal} medal, gems and first finish`);
    const saved = await savedDocument(session, store), savedSet = saved?.data.marathon.levelSets?.[FIRST_PLACE];
    expect(savedSet?.topRuns.length === LEVEL_NUMBER_OFFSET && savedSet.topRuns[FIRST_PLACE].timeMs === totalMs && savedSet.levels.join() === levelIds(config).slice(first, first + count).join(), "the save keeps the run with the world's levels");
    expect(saved?.data.marathon.topRuns.length === LEVEL_NUMBER_OFFSET && saved.data.stats.marathonsFinished === SEEDED_RUN + LEVEL_NUMBER_OFFSET, "the full marathon's runs stay as they were and the stats count both");

    focus(session, MarbleMenuAction.RestartMarathon);
    driver.press(Key.Enter);
    expect(await driver.levelLoaded() && driver.state.levelIndex === first && marathonOf(world).setIndex === SECOND_WORLD, "Retry runs the same world again");
    await clearMarathonLevel(session, first);
    expect(session.screen().includes("Best marathon here"), "the second run compares with the first one's split");
    driver.press(Key.Enter);
    expect(await driver.levelLoaded(), "the second level starts");
    press(session, Key.Escape);
    focus(session, MarbleMenuAction.LevelSelect);
    press(session, Key.Enter);
    focus(session, MarbleMenuAction.ConfirmAbandon);
    driver.press(Key.Enter);
    expect(await driver.titleLoaded() && driver.focusedButton()?.action === MarbleMenuAction.OpenMarathons, "abandoning it lands on Marathon");
    driver.press(Key.Enter);
    driver.settleMenu();
    expect(driver.focusedEntity() === driver.marathonRow(SECOND_WORLD) && session.screen().includes(`${secondsText(totalMs)} s`), "the choice opens on the world played last with its best time");
    press(session, Key.Escape);
    driver.focusButton(MarbleMenuAction.OpenRecords);
    press(session, Key.Enter);
    const heading = formatHudText(config.records.texts.setMarathonPageText, {name, count});
    for (let page = NO_MS; page < config.levels.length + config.levelSets.length && !session.screen().includes(heading); page++) driver.press(Key.Left);
    expect(session.screen().includes(heading) && session.screen().includes(`${secondsText(totalMs)} s`), `Records has a page for it ("${heading}")`);
    world.stop();
}

async function progressAfterLoading(marathon: unknown): Promise<{readonly progress: MarbleProgressData; readonly config: MarbleConfig}> {
    const written = PROGRESS_DOCUMENT.write!(noProgress()) as Record<string, unknown>;
    const session = await startCellsMarble(new MemorySaveDataStore([[PROGRESS_DOCUMENT.key, saveDocumentText(PROGRESS_DOCUMENT.version, {...written, marathon})]]));
    const loaded = {progress: marbleProgressOf(session.world).data, config: session.driver.config};
    session.world.stop();
    return loaded;
}

function runOver(levelCount: number): MarathonRun {
    const splitsMs = Array.from({length: levelCount}, (_, index) => (index + LEVEL_NUMBER_OFFSET) * SLOW_SPLIT_MS);
    return {timeMs: levelCount * SLOW_SPLIT_MS, falls: NO_FALLS, gems: NO_GEMS, run: SEEDED_RUN, splitsMs};
}

async function checkSaves(): Promise<void> {
    log("--- older saves keep the full marathon, and a world's runs go only when its levels change");
    const config = await marbleConfig(), ids = levelIds(config);
    const levelsOf = (setIndex: number): string[] => ids.slice(marathonFirstLevel(config, setIndex), marathonFirstLevel(config, setIndex) + marathonLevelCount(config, setIndex));
    const older = await progressAfterLoading({topRuns: [runOver(ids.length)]});
    expect(older.progress.marathonRuns.length === LEVEL_NUMBER_OFFSET && older.progress.setMarathons.length === NO_MARATHONS, "a save without world marathons loads and keeps its full run");
    const third = levelsOf(THIRD_WORLD), fourth = levelsOf(FOURTH_WORLD), second = levelsOf(SECOND_WORLD);
    const mixed = await progressAfterLoading({topRuns: [runOver(ids.length)], levelSets: [
        {levels: fourth, topRuns: [runOver(fourth.length)]},
        {levels: [...third].reverse(), topRuns: [runOver(third.length)]},
        {levels: second, topRuns: [runOver(second.length), runOver(second.length + LEVEL_NUMBER_OFFSET)]},
        {levels: "broken", topRuns: []},
    ]});
    const kept = (setIndex: number): number => marathonRunsOf(mixed.config, mixed.progress, setIndex).length;
    expect(kept(FOURTH_WORLD) === LEVEL_NUMBER_OFFSET, "runs are found by their levels, wherever the world stands in the list");
    expect(kept(THIRD_WORLD) === NO_MARATHONS, "runs over other levels are dropped even when the count matches");
    expect(kept(SECOND_WORLD) === LEVEL_NUMBER_OFFSET && kept(EVERY_SET) === LEVEL_NUMBER_OFFSET, "a run with the wrong number of splits or a broken entry goes alone");
}

async function main(): Promise<void> {
    await checkMedalTimes();
    await checkFullMarathonLock();
    await checkFullMarathon();
    await checkPauseRestartAndAbandon();
    await checkWorldMarathon();
    await checkSaves();
    finishMarbleTest("marble marathon");
}

void main();

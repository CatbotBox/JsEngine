import {Key} from "../../../src/engine/input";
import {MS_PER_SECOND} from "../../../src/engine/math";
import {MemorySaveDataStore, saveDocumentText} from "../../../src/engine/saveData";
import {formatHudText, UiFocus} from "../../../src/engine/ui";
import {MarbleMedal, MarbleRecord, MarbleSettings, TitlePanel} from "../../../demo/marble/generated/config";
import type {MarbleConfig} from "../../../demo/marble/generated/config";
import {FixedCalendarDate} from "../../../demo/marble/scripts/calendarDate";
import {savedGhostTrackOf} from "../../../demo/marble/scripts/ghostTrack";
import {LEVEL_NUMBER_OFFSET, secondsText} from "../../../demo/marble/scripts/levels";
import {MarbleMenuAction, TitlePage} from "../../../demo/marble/scripts/menuComponents";
import {marbleProgressOf} from "../../../demo/marble/scripts/progress";
import {PROGRESS_DOCUMENT, WITH_GHOSTS_VERSION} from "../../../demo/marble/scripts/saveDocument";
import type {LevelRecord} from "../../../demo/marble/scripts/saveDocument";
import type {RankedRun} from "../../../demo/marble/scripts/rankedRuns";
import type {MarbleDriver} from "../../support/marble/driver";
import {FIRST_ROLL_ROUTE} from "../../support/marble/levelRoutes";
import {fitsScreen, panelArea} from "../../support/marble/panels";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {CELLS_SIZE, startCellsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";

const FIRST_LEVEL = 0;
const LANES_LEVEL = 1;
const FIRST_ROLL_ID = "first-roll";
const LANES_ID = "lanes";
const ADJUST_AT_WAYPOINT = 4;
const CLOCK_RUNNING_FRAMES = 10;
const EXTRA_MS_BY_RUN: readonly number[] = [40000, 20000, 60000, 30000, 80000, 10000, 90000];
const NOT_RANKED = -1;
const SECOND_PLACE = 1;
const NO_FALLS = 0;
const NO_GEMS = 0;
const NO_COUNT = 0;
const ONE_LEVEL = 1;
const NO_MS = 0;
const PLAY_TIME_TOLERANCE_MS = 1;
const UNKNOWN_DATE_TEXT = "--";
const FIXED_DATE = "2026-12-10";
const DATE_SHAPE = /\d{4}-\d{2}-\d{2}/;
const SECONDS_PER_MINUTE = 60;
const OLD_BEST_MS = 23400;
const OLD_FALLS = 2;
const OLD_GEMS = 1;
const OLD_MUSIC_PERCENT = 30;
const FULL_PERCENT = 100;
const OLD_GHOST_MS = 23400;
const GHOST_SAMPLE_MS = 50;
const GHOST_STEP_UNITS = 0.001;
const GHOST_STEPS = [0, 0, 0, 10, 0, 10];
const LINE_BREAK = "\n";
const RECORDS_PANEL = "recordsPanel";
const STATS_PANEL = "statsPanel";

interface SavedDocument {
    readonly version: number;
    readonly data: {
        readonly levels: Record<string, LevelRecord>;
        readonly ghosts: Record<string, {readonly durationMs: number}>;
        readonly marathon: {readonly topRuns: readonly RankedRun[]};
        readonly stats: {readonly playTimeMs: number; readonly falls: number; readonly marathonsFinished: number; readonly runCount: number};
        readonly settings: {readonly musicVolumePercent: number} | null;
    };
}

async function savedDocument(session: MarbleSession, store: MemorySaveDataStore): Promise<SavedDocument | undefined> {
    await session.saveData.flush();
    const text = store.texts.get(PROGRESS_DOCUMENT.key);
    return text === undefined ? undefined : JSON.parse(text) as SavedDocument;
}

function focus(session: MarbleSession, action: MarbleMenuAction, levelIndexOrAny?: number): void {
    session.world.resources.get(UiFocus).focus(session.driver.button(action, levelIndexOrAny));
    session.driver.step();
}

function choose(session: MarbleSession, action: MarbleMenuAction, levelIndexOrAny?: number): void {
    focus(session, action, levelIndexOrAny);
    session.driver.press(Key.Enter);
    session.driver.settleMenu();
}

function playFirstRollAdding(driver: MarbleDriver, extraMs: number): boolean {
    driver.follow(FIRST_ROLL_ROUTE.slice(0, ADJUST_AT_WAYPOINT));
    driver.step(CLOCK_RUNNING_FRAMES);
    driver.state.elapsedMs += extraMs;
    driver.follow(FIRST_ROLL_ROUTE.slice(ADJUST_AT_WAYPOINT), () => driver.won);
    driver.release();
    driver.awaitResults();
    return driver.won;
}

function expectedRankOf(times: number[], timeMs: number, keptRuns: number): number {
    const below = times.findIndex(existing => timeMs < existing);
    const rank = below < NO_COUNT ? times.length : below;
    if (rank >= keptRuns) return NOT_RANKED;
    times.splice(rank, 0, timeMs);
    times.length = Math.min(times.length, keptRuns);
    return rank;
}

function lineWith(text: string, part: string): string {
    return text.split(LINE_BREAK).find(line => line.includes(part)) ?? "";
}

function playTimeTextOf(config: MarbleConfig, playTimeMs: number): string {
    const totalSeconds = Math.floor(playTimeMs / MS_PER_SECOND);
    return formatHudText(config.stats.texts.minutesText, {minutes: Math.floor(totalSeconds / SECONDS_PER_MINUTE), seconds: totalSeconds % SECONDS_PER_MINUTE});
}

async function checkTopRuns(): Promise<void> {
    log("--- each level keeps its five best runs in order, and the results name a run's place");
    const store = new MemorySaveDataStore();
    const session = await startCellsMarble(store), {driver} = session, config = driver.config, keptRuns = config.records.topRunCount;
    session.world.resources.insert(new FixedCalendarDate()).text = FIXED_DATE;
    expect(await driver.startLevelFromTitle(FIRST_LEVEL), "the first level starts from the title");
    const kept: number[] = [], timesMs: number[] = [];
    for (let run = 0; run < EXTRA_MS_BY_RUN.length; run++) {
        const label = `run ${run + LEVEL_NUMBER_OFFSET}`;
        if (run > NO_COUNT) {
            driver.press(Key.R);
            expect(await driver.levelLoaded(), `${label}: R on the results retries the level`);
        }
        expect(playFirstRollAdding(driver, EXTRA_MS_BY_RUN[run]), `${label}: the bot reaches the goal`);
        const timeMs = driver.state.elapsedMs, rank = expectedRankOf(kept, timeMs, keptRuns), text = session.screen();
        timesMs.push(timeMs);
        const place = rank === NOT_RANKED ? `no place in the top ${keptRuns}` : `place ${rank + LEVEL_NUMBER_OFFSET}`;
        expect(driver.state.rank === rank, `${label}: ${secondsText(timeMs)} s takes ${place} (rank ${driver.state.rank})`);
        const rankText = config.results.rankTexts[rank - SECOND_PLACE];
        if (rank >= SECOND_PLACE) expect(text.includes(rankText), `${label}: the results say "${rankText}"`);
        else expect(!config.results.rankTexts.some(shown => text.includes(shown)), `${label}: the results show no place text`);
        if (rank === NOT_RANKED) expect(driver.state.record === MarbleRecord.None, `${label}: a run outside the top ${keptRuns} is no record`);
    }
    const saved = await savedDocument(session, store), topRuns = saved?.data.levels[FIRST_ROLL_ID]?.topRuns ?? [];
    expect(saved?.version === PROGRESS_DOCUMENT.version, `the save is version ${PROGRESS_DOCUMENT.version} (${saved?.version})`);
    expect(topRuns.length === keptRuns && topRuns.every((run, place) => run.timeMs === kept[place]), `the save keeps the ${keptRuns} fastest of ${timesMs.length} runs in order (${topRuns.map(run => secondsText(run.timeMs)).join(", ")})`);
    expect(!topRuns.some(run => run.timeMs === Math.max(...timesMs)), "the slowest runs fall off the list");
    expect(topRuns.every(run => run.run >= LEVEL_NUMBER_OFFSET && run.run <= timesMs.length && run.falls === NO_FALLS), `each run is numbered by the run counter (${topRuns.map(run => run.run).join(", ")})`);
    expect(topRuns.every(run => run.date === FIXED_DATE), `each run saves the day it was played (${topRuns.map(run => run.date).join(", ")})`);
    expect(saved?.data.levels[FIRST_ROLL_ID]?.bestTimeMs === kept[NO_COUNT], "the best time is the first of the top runs");
    const playTimeMs = timesMs.reduce((sum, timeMs) => sum + timeMs, NO_MS);
    expect(saved?.data.stats.runCount === timesMs.length && Math.abs(saved.data.stats.playTimeMs - playTimeMs) < PLAY_TIME_TOLERANCE_MS, `the stats count ${timesMs.length} runs and ${secondsText(playTimeMs)} s of play (${saved?.data.stats.runCount}, ${saved?.data.stats.playTimeMs})`);

    log("--- the records panel pages through the levels at 80x24");
    choose(session, MarbleMenuAction.LevelSelect);
    expect(await driver.titleLoaded() && driver.titlePage() === TitlePage.Levels, "Level select returns to the Levels page");
    focus(session, MarbleMenuAction.StartLevel, FIRST_LEVEL);
    expect(driver.openFrontPage(), "Esc goes back to the front page");
    choose(session, MarbleMenuAction.OpenRecords);
    let text = session.screen();
    expect(fitsScreen(panelArea(session.world, RECORDS_PANEL), CELLS_SIZE.columns, CELLS_SIZE.rows) && driver.state.titlePanel === TitlePanel.Records, "Records opens a panel inside 80x24");
    const heading = formatHudText(config.records.texts.levelPageText, {number: FIRST_LEVEL + LEVEL_NUMBER_OFFSET, name: config.levels[FIRST_LEVEL].name});
    expect(text.includes(heading), `the panel opens on the focused level ("${heading}")`);
    const rowsInOrder = topRuns.every((run, place) => {
        const row = lineWith(text, `${place + LEVEL_NUMBER_OFFSET}.  `);
        return row.includes(`${secondsText(run.timeMs)} s`) && row.includes(FIXED_DATE) && row.includes(`${NO_GEMS}/${config.levels[FIRST_LEVEL].gemCount}`);
    });
    expect(rowsInOrder, `the panel lists the five runs with time, gems and date ("${lineWith(text, "1.  ").trim()}")`);
    driver.press(Key.Right);
    text = session.screen();
    expect(text.includes(config.levels[LANES_LEVEL].name) && lineWith(text, "1.  ").includes(config.records.texts.emptyText), "Right shows the next level, still without runs");
    driver.press(Key.Left);
    driver.press(Key.Left);
    expect(session.screen().includes(formatHudText(config.records.texts.marathonPageText, {count: config.levels.length})), "Left from the first level wraps to the marathon page");
    driver.press(Key.Escape);
    driver.settleMenu();
    expect(driver.onTitle && driver.state.titlePanel === TitlePanel.None && driver.focusedButton()?.action === MarbleMenuAction.OpenRecords && session.platform.quitCount === NO_COUNT, "Esc closes the panel back to the title without quitting");

    log("--- the stats panel totals play time, falls, clears, medals, gems and runs");
    choose(session, MarbleMenuAction.OpenStats);
    text = session.screen();
    expect(fitsScreen(panelArea(session.world, STATS_PANEL), CELLS_SIZE.columns, CELLS_SIZE.rows), "Stats opens a panel inside 80x24");
    const progress = marbleProgressOf(session.world).data, medal = progress.records.get(FIRST_ROLL_ID)?.bestMedal ?? MarbleMedal.None;
    const levelsWith = (wanted: MarbleMedal): number => medal === wanted ? ONE_LEVEL : NO_COUNT;
    const medals = formatHudText(config.stats.texts.medalsText, {gold: levelsWith(MarbleMedal.Gold), silver: levelsWith(MarbleMedal.Silver), bronze: levelsWith(MarbleMedal.Bronze)});
    const rows: readonly [string, string][] = [
        ["Play time", playTimeTextOf(config, playTimeMs)],
        ["Falls", `${NO_FALLS}`],
        ["Levels cleared", `${ONE_LEVEL}/${config.levels.length}`],
        ["Medals", medals],
        ["Marathons", `${NO_COUNT}`],
        ["Runs finished", `${timesMs.length}`],
    ];
    for (const [label, value] of rows) expect(lineWith(text, label).includes(value), `the stats show ${label} ${value} ("${lineWith(text, label).trim()}")`);
    driver.press(Key.Enter);
    driver.settleMenu();
    expect(driver.onTitle && driver.state.titlePanel === TitlePanel.None && driver.focusedButton()?.action === MarbleMenuAction.OpenStats, "Enter on Back closes the stats");

    log("--- reset progress clears the top runs, the marathon and the stats");
    choose(session, MarbleMenuAction.OpenSettings);
    choose(session, MarbleMenuAction.ResetProgress);
    choose(session, MarbleMenuAction.ConfirmReset);
    driver.press(Key.Escape);
    driver.settleMenu();
    const reset = await savedDocument(session, store);
    const cleared = reset !== undefined && Object.keys(reset.data.levels).length === NO_COUNT && reset.data.marathon.topRuns.length === NO_COUNT;
    expect(cleared && reset.data.stats.runCount === NO_COUNT && reset.data.stats.playTimeMs === NO_MS && reset.data.stats.marathonsFinished === NO_COUNT, `the reset save holds no runs and zeroed stats (${JSON.stringify(reset?.data.stats)})`);
    choose(session, MarbleMenuAction.OpenStats);
    text = session.screen();
    expect(lineWith(text, "Runs finished").includes(`${NO_COUNT}`) && lineWith(text, "Levels cleared").includes(`0/${config.levels.length}`), "the stats panel shows the reset totals");
    driver.press(Key.Escape);
    driver.settleMenu();
    focus(session, MarbleMenuAction.StartLevel, FIRST_LEVEL);
    choose(session, MarbleMenuAction.OpenRecords);
    expect(lineWith(session.screen(), "1.  ").includes(config.records.texts.emptyText), "the records panel is empty after the reset");
    session.world.stop();
}

function versionFourText(): string {
    const ghost = {durationMs: OLD_GHOST_MS, sampleIntervalMs: GHOST_SAMPLE_MS, positionStepUnits: GHOST_STEP_UNITS, positionSteps: Int16Array.from(GHOST_STEPS), splits: new Map<string, number>()};
    const levels = {[LANES_ID]: {bestTimeMs: OLD_BEST_MS, fewestFalls: OLD_FALLS, bestMedal: MarbleMedal.Bronze, mostGems: OLD_GEMS}};
    const settings = {musicVolumePercent: OLD_MUSIC_PERCENT, effectsVolumePercent: FULL_PERCENT, tiltSensitivityPercent: FULL_PERCENT, invertTiltForward: false, uiSizePercent: FULL_PERCENT, fullscreen: false, showGhost: true};
    return saveDocumentText(WITH_GHOSTS_VERSION, {levels, unlocked: [LANES_ID], settings, ghosts: {[LANES_ID]: savedGhostTrackOf(ghost)}});
}

async function checkMigration(): Promise<void> {
    log("--- a version 4 save becomes version 5 with each record as a one-run list");
    const store = new MemorySaveDataStore([[PROGRESS_DOCUMENT.key, versionFourText()]]);
    const session = await startCellsMarble(store), {driver, world} = session, config = driver.config;
    expect(await driver.titleLoaded(), "the title opens on a version 4 save");
    const progress = marbleProgressOf(world).data, lanes = progress.records.get(LANES_ID), onlyRun = lanes?.topRuns[NO_COUNT];
    expect(lanes?.topRuns.length === LEVEL_NUMBER_OFFSET && onlyRun?.timeMs === OLD_BEST_MS && onlyRun.falls === OLD_FALLS && onlyRun.gems === OLD_GEMS, `the old record becomes one top run (${JSON.stringify(lanes?.topRuns)})`);
    expect(lanes?.bestTimeMs === OLD_BEST_MS && lanes.bestMedal === MarbleMedal.Bronze && progress.unlocked.has(LANES_ID), "the best time, medal and unlock survive");
    expect(progress.ghosts.get(LANES_ID)?.durationMs === OLD_GHOST_MS, "the ghost survives");
    expect(world.resources.get(MarbleSettings).musicVolumePercent === OLD_MUSIC_PERCENT, "the settings survive");
    expect(progress.marathonRuns.length === NO_COUNT && progress.stats.runCount === NO_COUNT, "the upgrade starts with no marathons and empty stats");
    expect(driver.openLevelsPage(), "the Levels page opens");
    focus(session, MarbleMenuAction.StartLevel, LANES_LEVEL);
    expect(driver.openFrontPage(), "Esc goes back to the front page");
    choose(session, MarbleMenuAction.OpenRecords);
    const row = lineWith(session.screen(), "1.  ");
    expect(row.includes(`${secondsText(OLD_BEST_MS)} s`) && row.includes(UNKNOWN_DATE_TEXT) && !DATE_SHAPE.test(row), `the records panel shows the old run without a date ("${row.trim()}")`);
    driver.press(Key.Escape);
    driver.settleMenu();
    choose(session, MarbleMenuAction.OpenSettings);
    driver.press(Key.Right);
    driver.press(Key.Escape);
    driver.settleMenu();
    const saved = await savedDocument(session, store), savedLanes = saved?.data.levels[LANES_ID];
    expect(saved?.version === PROGRESS_DOCUMENT.version && savedLanes?.topRuns.length === LEVEL_NUMBER_OFFSET && savedLanes.topRuns[NO_COUNT].timeMs === OLD_BEST_MS,
        `the next save writes version ${PROGRESS_DOCUMENT.version} with the one-run list (${JSON.stringify(savedLanes)})`);
    expect(saved?.data.ghosts[LANES_ID]?.durationMs === OLD_GHOST_MS && saved.data.marathon.topRuns.length === NO_COUNT && saved.data.stats.runCount === NO_COUNT, "the rewritten save keeps the ghost and adds empty marathon and stats");
    session.world.stop();
}

async function main(): Promise<void> {
    await checkTopRuns();
    await checkMigration();
    finishMarbleTest("marble records");
}

void main();

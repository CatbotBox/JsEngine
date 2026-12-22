import {Key} from "../../../src/engine/input";
import {MemorySaveDataStore, SAVE_DOCUMENT_FORMAT, saveDocumentText} from "../../../src/engine/saveData";
import {MarbleMedal, MarblePhase, MarbleRecord, MarbleSettings} from "../../../demo/marble/generated/config";
import {MarbleMenuAction} from "../../../demo/marble/scripts/menuComponents";
import {marbleProgressOf, medalFor} from "../../../demo/marble/scripts/progress";
import {noProgress, PROGRESS_DOCUMENT, RECORDS_ONLY_VERSION, WITH_SETTINGS_VERSION} from "../../../demo/marble/scripts/saveDocument";
import {secondsText} from "../../../demo/marble/scripts/levels";
import type {MarbleDriver} from "../../support/marble/driver";
import {FIRST_ROLL_ROUTE, playGrandTour} from "../../support/marble/levelRoutes";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {progressStore, startCellsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";

const FIRST_LEVEL = 0;
const LANES_LEVEL = 1;
const FIRST_ROLL_ID = "first-roll";
const LANES_ID = "lanes";
const SLOWER_BY_MS = 20000;
const FAST_RUN_MS = 1000;
const NO_FALLS = 0;
const ADJUST_AT_WAYPOINT = 4;
const CLOCK_RUNNING_FRAMES = 10;
const UNREADABLE_TEXT = "this is not a save";
const OLD_VERSION = 0;
const FUTURE_VERSION = PROGRESS_DOCUMENT.version + 1;
const LINE_BREAK = "\n";
const NO_SETTINGS = undefined;
const GRAND_TOUR_LEVEL = 7;
const UNLOCKED_TO_GRAND_TOUR: readonly string[] = ["lanes", "labyrinth", "ferries", "summit", "bumper-alley", "slipstream", "grand-tour"];
const LANES_BEST_MS = 21000;
const LANES_FEWEST_FALLS = 2;
const NO_GEMS = 0;
const SAVED_MUSIC_PERCENT = 30;
const FULL_PERCENT = 100;
const BEST_TOTAL_PREFIX = "Best times total";

interface SavedProgress {
    readonly levels: Record<string, {readonly bestTimeMs: number; readonly fewestFalls: number; readonly bestMedal: string; readonly mostGems?: number}>;
    readonly unlocked: readonly string[];
}

async function savedProgress(session: MarbleSession, store: MemorySaveDataStore): Promise<SavedProgress | undefined> {
    await session.saveData.flush();
    const text = store.texts.get(PROGRESS_DOCUMENT.key);
    return text === undefined ? undefined : (JSON.parse(text) as {data: SavedProgress}).data;
}

function playFirstRollAdjusting(driver: MarbleDriver, adjust: () => void): boolean {
    driver.follow(FIRST_ROLL_ROUTE.slice(0, ADJUST_AT_WAYPOINT));
    driver.step(CLOCK_RUNNING_FRAMES);
    adjust();
    driver.follow(FIRST_ROLL_ROUTE.slice(ADJUST_AT_WAYPOINT), () => driver.won);
    driver.release();
    driver.awaitResults();
    return driver.won;
}

function rowOf(text: string, levelName: string): string {
    return text.split(LINE_BREAK).find(line => line.includes(levelName)) ?? "";
}

async function checkRecords(): Promise<void> {
    log("--- a completion saves its record and unlocks the next level; only better runs replace it");
    const store = new MemorySaveDataStore();
    const first = await startCellsMarble(store);
    const {driver} = first, config = driver.config, times = config.levels[FIRST_LEVEL].medalTimes;
    expect(await driver.startLevelFromTitle(FIRST_LEVEL), "the first level starts from the title");
    expect(playFirstRollAdjusting(driver, () => undefined), "the bot reaches the first goal");
    const firstMs = driver.state.elapsedMs, firstMedal = medalFor(times, firstMs);
    let saved = await savedProgress(first, store);
    const firstRecord = saved?.levels[FIRST_ROLL_ID];
    expect(firstRecord?.bestTimeMs === firstMs && firstRecord.fewestFalls === NO_FALLS && firstRecord.bestMedal === firstMedal, `the save holds the best time, falls and medal (${JSON.stringify(firstRecord)})`);
    expect(saved?.unlocked.includes(LANES_ID) === true, "the save unlocks the lanes");
    expect(driver.state.record === MarbleRecord.FirstClear && first.screen().includes(config.results.firstClearText), "the results call it a first clear");
    expect(first.screen().includes(`${config.medalNames[firstMedal]} medal!`), `the results name the ${firstMedal} medal`);

    driver.press(Key.R);
    expect(await driver.levelLoaded(), "R on the results retries the level");
    expect(playFirstRollAdjusting(driver, () => {
        driver.state.elapsedMs += SLOWER_BY_MS;
    }), "a slower second run reaches the goal");
    saved = await savedProgress(first, store);
    expect(saved?.levels[FIRST_ROLL_ID]?.bestTimeMs === firstMs, `a worse run keeps the record (${saved?.levels[FIRST_ROLL_ID]?.bestTimeMs})`);
    expect(driver.state.record === MarbleRecord.None && !first.screen().includes(config.results.newBestText), "a worse run shows no new best");
    const slowText = first.screen();
    expect(driver.state.medal === MarbleMedal.None && slowText.includes(config.results.noMedalText), `the slow run earns no medal (${driver.state.medal})`);
    expect(slowText.includes(`${config.medalNames.bronze} needs ${secondsText(times.bronzeMs)} s`), "the results say what bronze needs");

    expect(driver.click(driver.button(MarbleMenuAction.RestartLevel)) && await driver.levelLoaded(), "clicking Retry reloads the level");
    expect(playFirstRollAdjusting(driver, () => {
        driver.state.elapsedMs = FAST_RUN_MS;
    }), "a faster third run reaches the goal");
    const bestMs = driver.state.elapsedMs;
    saved = await savedProgress(first, store);
    expect(saved?.levels[FIRST_ROLL_ID]?.bestTimeMs === bestMs && bestMs < firstMs, `a better run replaces the best time (${saved?.levels[FIRST_ROLL_ID]?.bestTimeMs})`);
    expect(saved?.levels[FIRST_ROLL_ID]?.bestMedal === MarbleMedal.Gold && driver.state.medal === MarbleMedal.Gold, "the better run earns gold and saves it");
    expect(driver.state.record === MarbleRecord.NewBest && first.screen().includes(config.results.newBestText), "the better run shows New best!");
    await first.saveData.flush();
    first.world.stop();

    log("--- progress survives a restart against the same store");
    const second = await startCellsMarble(store);
    expect(await second.driver.titleLoaded(), "the restarted game opens on the title");
    expect(second.screen().includes(config.title.continueLabel), `the front page offers ${config.title.continueLabel}`);
    expect(second.driver.openLevelsPage(), "the Levels page opens");
    const text = second.screen(), firstRow = rowOf(text, config.levels[FIRST_LEVEL].name);
    expect(firstRow.includes(`${secondsText(bestMs)} s`) && firstRow.includes(config.medalNames.gold), `the Levels page shows the saved best time and gold ("${firstRow.trim()}")`);
    expect(!second.driver.isDisabled(second.driver.button(MarbleMenuAction.StartLevel, LANES_LEVEL)), "the lanes stay unlocked");
    expect(second.driver.focusedButton()?.levelIndex === LANES_LEVEL, "the Levels page focuses the newest unlocked level");
    second.world.stop();
}

async function checkFallback(label: string, text: string): Promise<void> {
    const session = await startCellsMarble(new MemorySaveDataStore([[PROGRESS_DOCUMENT.key, text]]));
    const {driver} = session;
    expect(await driver.titleLoaded(), `${label}: the title opens`);
    const locked = driver.config.levels.every((level, index) => index === FIRST_LEVEL || driver.levelLockedOnTitle(index));
    driver.showLevelRow(FIRST_LEVEL);
    expect(locked && rowOf(session.screen(), driver.config.levels[FIRST_LEVEL].name).includes(driver.config.title.noRecordText), `${label}: the progress falls back to a fresh start`);
    expect(await driver.startLevelFromTitle(FIRST_LEVEL) && driver.state.phase === MarblePhase.Playing, `${label}: the first level still starts`);
    session.world.stop();
}

async function checkUnreadableSaves(): Promise<void> {
    log("--- unreadable, old and malformed saves fall back to defaults");
    const goodShape = PROGRESS_DOCUMENT.write!({...noProgress(), unlocked: new Set([LANES_ID]), settings: NO_SETTINGS});
    await checkFallback("unreadable text", UNREADABLE_TEXT);
    await checkFallback("an old version", JSON.stringify({format: SAVE_DOCUMENT_FORMAT, version: OLD_VERSION, data: goodShape}));
    await checkFallback("a newer version", saveDocumentText(FUTURE_VERSION, goodShape));
    await checkFallback("a malformed record", saveDocumentText(PROGRESS_DOCUMENT.version, {levels: {[FIRST_ROLL_ID]: {bestTimeMs: "fast"}}, unlocked: [LANES_ID]}));
}

async function checkLastLevelWithGaps(): Promise<void> {
    log("--- winning the last level with other levels unplayed claims no full clear");
    const session = await startCellsMarble(progressStore([], UNLOCKED_TO_GRAND_TOUR));
    const {driver} = session, config = driver.config;
    expect(await driver.startLevelFromTitle(GRAND_TOUR_LEVEL), "the grand tour starts from the title");
    expect(playGrandTour(driver) && driver.won, "the bot wins the grand tour");
    driver.release();
    driver.awaitResults();
    const text = session.screen();
    expect(text.includes(config.results.firstClearText) && !text.includes(config.results.allClearedText) && !text.includes(BEST_TOTAL_PREFIX), "the results show the clear without an all-cleared line or a best times total");
    session.world.stop();
}

interface OldSave {
    readonly version: number;
    readonly label: string;
    readonly withSettings: boolean;
}

const OLD_SAVES: readonly OldSave[] = [
    {version: RECORDS_ONLY_VERSION, label: "a records-only save", withSettings: false},
    {version: WITH_SETTINGS_VERSION, label: "a save with settings", withSettings: true},
];

function oldSaveText(save: OldSave): string {
    const levels = {[LANES_ID]: {bestTimeMs: LANES_BEST_MS, fewestFalls: LANES_FEWEST_FALLS, bestMedal: MarbleMedal.Bronze}};
    const settings = {musicVolumePercent: SAVED_MUSIC_PERCENT, effectsVolumePercent: FULL_PERCENT, tiltSensitivityPercent: FULL_PERCENT, invertTiltForward: false, uiSizePercent: FULL_PERCENT, fullscreen: false};
    return saveDocumentText(save.version, save.withSettings ? {levels, unlocked: [LANES_ID], settings} : {levels, unlocked: [LANES_ID]});
}

async function checkOldSave(save: OldSave): Promise<void> {
    const store = new MemorySaveDataStore([[PROGRESS_DOCUMENT.key, oldSaveText(save)]]);
    const session = await startCellsMarble(store), {driver} = session;
    expect(await driver.titleLoaded(), `${save.label}: the title opens`);
    const lanes = marbleProgressOf(session.world).data.records.get(LANES_ID);
    expect(lanes?.bestTimeMs === LANES_BEST_MS && lanes.fewestFalls === LANES_FEWEST_FALLS && lanes.bestMedal === MarbleMedal.Bronze, `${save.label}: the record survives the upgrade (${JSON.stringify(lanes)})`);
    expect(lanes?.mostGems === NO_GEMS, `${save.label}: the upgraded record has no gems yet`);
    expect(driver.openLevelsPage(), `${save.label}: the Levels page opens`);
    const lanesRow = rowOf(session.screen(), driver.config.levels[LANES_LEVEL].name);
    expect(lanesRow.includes(`${secondsText(LANES_BEST_MS)} s`) && lanesRow.includes(`${NO_GEMS}/${driver.config.levels[LANES_LEVEL].gemCount}`), `${save.label}: the Levels page shows the old time with no gems ("${lanesRow.trim()}")`);
    const musicPercent = session.world.resources.get(MarbleSettings).musicVolumePercent;
    expect(!save.withSettings || musicPercent === SAVED_MUSIC_PERCENT, `${save.label}: saved settings still apply (${musicPercent}%)`);
    expect(await driver.startLevelFromTitle(FIRST_LEVEL) && playFirstRollAdjusting(driver, () => undefined), `${save.label}: the first level is won after the upgrade`);
    const saved = await savedProgress(session, store);
    const text = store.texts.get(PROGRESS_DOCUMENT.key) ?? "";
    expect((JSON.parse(text) as {version: number}).version === PROGRESS_DOCUMENT.version, `${save.label}: the next save writes version ${PROGRESS_DOCUMENT.version}`);
    expect(saved?.levels[LANES_ID]?.bestTimeMs === LANES_BEST_MS && saved.levels[LANES_ID]?.mostGems === NO_GEMS, `${save.label}: the rewritten save keeps the old record with no gems`);
    session.world.stop();
}

async function checkOldSaves(): Promise<void> {
    log("--- saves from before gems upgrade with their records intact and no gems");
    for (const save of OLD_SAVES) await checkOldSave(save);
}

async function main(): Promise<void> {
    await checkRecords();
    await checkLastLevelWithGaps();
    await checkUnreadableSaves();
    await checkOldSaves();
    finishMarbleTest("marble progress");
}

void main();

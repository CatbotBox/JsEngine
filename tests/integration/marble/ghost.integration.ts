import {EntityQuery} from "../../../src/engine/core";
import type {DebugWorld, Entity} from "../../../src/engine/core";
import {Key} from "../../../src/engine/input";
import {Vec} from "../../../src/engine/math";
import {BoxCollider, PhysicsBody, SphereCollider} from "../../../src/engine/physics";
import {MemorySaveDataStore, saveDocumentText} from "../../../src/engine/saveData";
import {formatHudText, UiText} from "../../../src/engine/ui";
import {MarbleMedal, MarbleSettings} from "../../../demo/marble/generated/config";
import type {GhostRace} from "../../../demo/marble/generated/config";
import {BannerText, RaceGhost} from "../../../demo/marble/scripts/components";
import {GhostRecorder} from "../../../demo/marble/scripts/ghostRecorder";
import {ghostTrackOf, placeOnTrack} from "../../../demo/marble/scripts/ghostTrack";
import type {GhostTrack} from "../../../demo/marble/scripts/ghostTrack";
import {secondsText} from "../../../demo/marble/scripts/levels";
import {MarbleMenuAction} from "../../../demo/marble/scripts/menuComponents";
import {marbleProgressOf} from "../../../demo/marble/scripts/progress";
import {PROGRESS_DOCUMENT, WITH_GEMS_VERSION} from "../../../demo/marble/scripts/saveDocument";
import {MarbleSetting} from "../../../demo/marble/scripts/settingsComponents";
import {settingRowOf} from "../../../demo/marble/scripts/settingsDisplay";
import type {MarbleDriver} from "../../support/marble/driver";
import {raceGhostOf} from "../../support/marble/effects";
import {FIRST_ROLL_ROUTE} from "../../support/marble/levelRoutes";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {progressStore, startCellsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";

const FIRST_LEVEL = 0;
const FIRST_ROLL_ID = "first-roll";
const LANES_ID = "lanes";
const STALL_WAYPOINT = 1;
const FIRST_STALL_MS = 3000;
const SLOWER_STALL_MS = 6000;
const NO_STALL_MS = 0;
const THIRTY_SECONDS_MS = 30000;
const THIRTY_SECOND_GHOST_SAVE_CHARACTERS = 6000;
const GHOST_CHECKS = 6;
const SAVED_TRACK_TOLERANCE_UNITS = 1e-4;
const FIRST_RUN_TOLERANCE_UNITS = 0.1;
const MARBLE_OVERLAP_UNITS = 0.4;
const PAUSED_FRAMES = 30;
const HIDDEN_CHECK_FRAMES = 60;
const NO_MS = 0;
const NO_COUNT = 0;
const GHOST_PERIOD_FRAMES = 20;
const OLD_BEST_MS = 21000;
const OLD_FALLS = 2;
const OLD_GEMS = 2;
const OLD_MUSIC_PERCENT = 50;
const FULL_PERCENT = 100;
const SLOW_FRAME_MS = 1000 / 30;
const FAST_FRAME_MS = 1000 / 144;
const TEST_RUN_MS = 2000;
const TEST_SPEED_UNITS_PER_MS = 0.003;
const OVERLONG_EXTRA_MS = 1000;
const WITH_ENTITIES = {includeEntity: true} as const;

interface TimedPosition {
    readonly ms: number;
    readonly x: number;
    readonly y: number;
    readonly z: number;
}

interface SavedGhosts {
    readonly version: number;
    readonly data: {readonly ghosts?: Record<string, unknown>; readonly settings?: {readonly showGhost?: boolean} | null; readonly levels: Record<string, {readonly bestTimeMs: number; readonly mostGems: number}>};
}

async function savedDocument(session: MarbleSession, store: MemorySaveDataStore): Promise<SavedGhosts | undefined> {
    await session.saveData.flush();
    const text = store.texts.get(PROGRESS_DOCUMENT.key);
    return text === undefined ? undefined : JSON.parse(text) as SavedGhosts;
}

async function savedTrack(session: MarbleSession, store: MemorySaveDataStore): Promise<GhostTrack | undefined> {
    return ghostTrackOf((await savedDocument(session, store))?.data.ghosts?.[FIRST_ROLL_ID]);
}

function playFirstRollStalling(driver: MarbleDriver, stallMs: number, watch: () => void): boolean {
    const stop = () => {
        watch();
        return driver.won;
    };
    const [x, z] = FIRST_ROLL_ROUTE[STALL_WAYPOINT];
    const reached = driver.follow(FIRST_ROLL_ROUTE.slice(0, STALL_WAYPOINT + 1), stop);
    const untilMs = driver.state.elapsedMs + stallMs;
    while (stallMs > NO_STALL_MS && driver.state.elapsedMs < untilMs) {
        driver.steerUntil(() => x, () => z, () => {
            watch();
            return driver.state.elapsedMs >= untilMs;
        });
    }
    const finished = driver.follow(FIRST_ROLL_ROUTE.slice(STALL_WAYPOINT + 1), stop);
    driver.release();
    return reached && finished && driver.won;
}

function positionAt(run: readonly TimedPosition[], ms: number): TimedPosition | undefined {
    for (let i = 1; i < run.length; i++) {
        const before = run[i - 1], after = run[i];
        if (after.ms < ms || after.ms === before.ms) continue;
        const fraction = (ms - before.ms) / (after.ms - before.ms);
        return {ms, x: before.x + (after.x - before.x) * fraction, y: before.y + (after.y - before.y) * fraction, z: before.z + (after.z - before.z) * fraction};
    }
    return undefined;
}

function bannerColor(world: DebugWorld): number {
    let color = Number.NaN;
    new EntityQuery(world, [BannerText, UiText]).stream({read: {label: UiText}}).consume(row => {
        color = row.label.foreground as number;
    });
    return color;
}

function raceGhostEntity(world: DebugWorld): Entity | undefined {
    let found: Entity | undefined;
    new EntityQuery(world, [RaceGhost]).stream({read: {ghost: RaceGhost}}, {...WITH_ENTITIES, includeDisabled: true}).consume(row => {
        found = row.entity;
    });
    return found;
}

function splitOf(driver: MarbleDriver, splitMs: number): string {
    const race = driver.config.ghostRace;
    const split = formatHudText(splitMs <= NO_MS ? race.aheadText : race.behindText, {time: secondsText(Math.abs(splitMs))});
    return formatHudText(race.finishSplitText, {split});
}

async function retry(driver: MarbleDriver): Promise<boolean> {
    driver.awaitResults();
    driver.press(Key.R);
    return driver.levelLoaded();
}

async function openSettingsFromTitle(session: MarbleSession): Promise<boolean> {
    const {driver} = session;
    if (!await driver.titleLoaded() || !driver.openFrontPage()) return false;
    while (driver.focusedButton()?.action !== MarbleMenuAction.OpenSettings) driver.press(Key.Down);
    driver.press(Key.Enter);
    driver.settleMenu();
    return driver.state.settingsOpen;
}

function focusedSetting(session: MarbleSession): string | undefined {
    return settingRowOf(session.world.entityManager, session.driver.focusedEntity())?.setting;
}

async function checkRaces(): Promise<void> {
    log("--- the first clear saves a ghost, a slower run races it, a faster run replaces it");
    const store = progressStore([], []);
    const session = await startCellsMarble(store), {driver, world} = session, race = driver.config.ghostRace;
    expect(await driver.startLevelFromTitle(FIRST_LEVEL), "the first level starts");
    const firstRun: TimedPosition[] = [];
    let ghostSeen = false;
    const recordRun = () => {
        const marble = driver.marble();
        firstRun.push({ms: driver.state.elapsedMs, x: marble.x, y: marble.y, z: marble.z});
        if (raceGhostOf(world).shown) ghostSeen = true;
    };
    expect(playFirstRollStalling(driver, FIRST_STALL_MS, recordRun), "the bot clears the first level with a short stall");
    const firstMs = driver.state.elapsedMs;
    expect(!ghostSeen && driver.state.ghostTimeMs === NO_MS, "no ghost races the first attempt");
    const first = await savedTrack(session, store);
    expect(first !== undefined && first.durationMs === firstMs && first.sampleIntervalMs === race.sampleIntervalMs, `the first clear saves a ghost of ${secondsText(firstMs)} s (${first?.durationMs})`);
    const saved = await savedDocument(session, store);
    expect(saved?.version === PROGRESS_DOCUMENT.version && PROGRESS_DOCUMENT.version > WITH_GEMS_VERSION, `the save is version ${saved?.version}`);

    log("--- a slower run shows the ghost along the first path and keeps it");
    expect(await retry(driver), "R retries the level");
    expect(!raceGhostOf(world).shown && driver.state.ghostTimeMs === firstMs, "the ghost waits for the clock to start");
    const ghost = raceGhostEntity(world);
    const entityManager = world.entityManager;
    expect(ghost !== undefined && !entityManager.hasComponent(ghost, SphereCollider) && !entityManager.hasComponent(ghost, BoxCollider) && !entityManager.hasComponent(ghost, PhysicsBody), "the ghost has no collider and no body");
    let checks = NO_COUNT, savedMatches = NO_COUNT, firstRunMatches = NO_COUNT, closest = Number.POSITIVE_INFINITY, frames = NO_COUNT, lastMs = Number.NaN;
    const ghostUnits = Vec.alloc3();
    const checkGhost = () => {
        const ms = driver.state.elapsedMs;
        if (ms === lastMs || ms === NO_MS || ms >= firstMs || first === undefined) return;
        lastMs = ms;
        const shown = raceGhostOf(world), marble = driver.marble();
        closest = Math.min(closest, Math.hypot(shown.x - marble.x, shown.z - marble.z));
        if (frames++ % GHOST_PERIOD_FRAMES !== NO_COUNT) return;
        placeOnTrack(first, ms, ghostUnits);
        const recorded = positionAt(firstRun, ms);
        checks++;
        if (shown.shown && Math.hypot(shown.x - Vec.x(ghostUnits), shown.y - Vec.y(ghostUnits), shown.z - Vec.z(ghostUnits)) < SAVED_TRACK_TOLERANCE_UNITS) savedMatches++;
        if (recorded !== undefined && Math.hypot(shown.x - recorded.x, shown.y - recorded.y, shown.z - recorded.z) < FIRST_RUN_TOLERANCE_UNITS) firstRunMatches++;
    };
    const [x, z] = FIRST_ROLL_ROUTE[STALL_WAYPOINT];
    driver.follow(FIRST_ROLL_ROUTE.slice(0, STALL_WAYPOINT + 1), () => {
        checkGhost();
        return false;
    });
    driver.release();
    driver.press(Key.Escape);
    driver.settleMenu();
    const pausedAt = raceGhostOf(world), pausedMs = driver.state.elapsedMs;
    driver.step(PAUSED_FRAMES);
    const later = raceGhostOf(world);
    expect(driver.state.paused && later.shown && later.x === pausedAt.x && later.z === pausedAt.z && driver.state.elapsedMs === pausedMs, `the ghost freezes while paused (${pausedAt.x.toFixed(3)}, ${pausedAt.z.toFixed(3)})`);
    driver.press(Key.Escape);
    expect(!driver.state.paused, "Esc resumes");
    const untilMs = driver.state.elapsedMs + SLOWER_STALL_MS;
    while (driver.state.elapsedMs < untilMs) driver.steerUntil(() => x, () => z, () => {
        checkGhost();
        return driver.state.elapsedMs >= untilMs;
    });
    driver.follow(FIRST_ROLL_ROUTE.slice(STALL_WAYPOINT + 1), () => {
        checkGhost();
        return driver.won;
    });
    driver.release();
    const slowMs = driver.state.elapsedMs;
    expect(driver.won && slowMs > firstMs, `the slower run wins later (${secondsText(slowMs)} s vs ${secondsText(firstMs)} s)`);
    expect(checks >= GHOST_CHECKS && savedMatches === checks, `the ghost sits on the saved samples at every check (${savedMatches}/${checks})`);
    expect(firstRunMatches === checks, `the ghost follows the first run's path (${firstRunMatches}/${checks})`);
    expect(closest < MARBLE_OVERLAP_UNITS, `the marble rolls through the ghost (closest ${closest.toFixed(3)} units)`);
    expect(driver.bannerShown() === splitOf(driver, slowMs - firstMs) && bannerColor(world) === (race.behindColor as number), `the finish banner shows a red plus split ("${driver.bannerShown()}")`);
    driver.awaitResults();
    expect(session.screen().includes(formatHudText(driver.config.results.bestDeltaText, {delta: formatHudText(race.behindText, {time: secondsText(slowMs - firstMs)})})), "the results say how far the run was behind the best");
    expect((await savedTrack(session, store))?.durationMs === firstMs, "the slower run keeps the first ghost");

    log("--- a faster run beats and replaces the ghost");
    expect(await retry(driver), "R retries again");
    expect(playFirstRollStalling(driver, NO_STALL_MS, () => undefined), "the bot clears the level without stalling");
    const fastMs = driver.state.elapsedMs;
    expect(fastMs < firstMs && driver.bannerShown() === splitOf(driver, fastMs - firstMs) && bannerColor(world) === (race.aheadColor as number), `the finish banner shows a green minus split ("${driver.bannerShown()}")`);
    driver.awaitResults();
    expect(session.screen().includes(formatHudText(driver.config.results.bestDeltaText, {delta: formatHudText(race.aheadText, {time: secondsText(firstMs - fastMs)})})), "the results say by how much the run beat the best");
    expect((await savedTrack(session, store))?.durationMs === fastMs, "the faster run replaces the ghost");

    log("--- ghost off in the settings hides it");
    driver.press(Key.Up);
    while (driver.focusedButton()?.action !== MarbleMenuAction.LevelSelect) driver.press(Key.Down);
    driver.press(Key.Enter);
    expect(await openSettingsFromTitle(session), "the settings open from the title");
    while (focusedSetting(session) !== MarbleSetting.Ghost) driver.press(Key.Down);
    driver.press(Key.Enter);
    const settings = world.resources.get(MarbleSettings);
    expect(!settings.showGhost && session.screen().includes(driver.config.settingsTexts.offText), "Enter turns the ghost off");
    expect((await savedDocument(session, store))?.data.settings?.showGhost === false, "the ghost setting is saved");
    driver.press(Key.Escape);
    driver.settleMenu();
    expect(await driver.startLevelFromTitle(FIRST_LEVEL), "the first level starts again");
    driver.hold([Key.W]);
    let hiddenFrames = NO_COUNT;
    for (let frame = 0; frame < HIDDEN_CHECK_FRAMES; frame++) {
        driver.step();
        if (!raceGhostOf(world).shown) hiddenFrames++;
    }
    driver.release();
    expect(driver.state.elapsedMs > NO_MS && hiddenFrames === HIDDEN_CHECK_FRAMES, `the ghost stays hidden with the clock running (${hiddenFrames}/${HIDDEN_CHECK_FRAMES})`);

    log("--- reset progress clears the ghosts");
    driver.press(Key.Escape);
    driver.settleMenu();
    while (driver.focusedButton()?.action !== MarbleMenuAction.LevelSelect) driver.press(Key.Down);
    driver.press(Key.Enter);
    expect(await openSettingsFromTitle(session), "the settings open for a reset");
    while (driver.focusedButton()?.action !== MarbleMenuAction.ResetProgress) driver.press(Key.Down);
    driver.press(Key.Enter);
    driver.settleMenu();
    driver.press(Key.Left);
    driver.press(Key.Enter);
    driver.settleMenu();
    const reset = await savedDocument(session, store);
    expect(reset !== undefined && Object.keys(reset.data.ghosts ?? {}).length === NO_COUNT && marbleProgressOf(world).data.ghosts.size === NO_COUNT, `reset clears every ghost (${JSON.stringify(Object.keys(reset?.data.ghosts ?? {}))})`);
    driver.press(Key.Escape);
    driver.settleMenu();

    log("--- a 30 s run saves a small ghost");
    expect(await driver.startLevelFromTitle(FIRST_LEVEL), "the first level starts after the reset");
    expect(playFirstRollStalling(driver, THIRTY_SECONDS_MS - fastMs, () => undefined), "the bot clears the level in about 30 s");
    const longMs = driver.state.elapsedMs;
    const longGhost = (await savedDocument(session, store))?.data.ghosts?.[FIRST_ROLL_ID];
    const savedCharacters = JSON.stringify(longGhost ?? {}).length;
    expect(longGhost !== undefined && longMs >= THIRTY_SECONDS_MS && savedCharacters < THIRTY_SECOND_GHOST_SAVE_CHARACTERS,
        `a ${secondsText(longMs)} s ghost takes ${savedCharacters} characters of the save (under ${THIRTY_SECOND_GHOST_SAVE_CHARACTERS})`);
    session.world.stop();
}

async function checkMigration(): Promise<void> {
    log("--- a version 3 save upgrades with its records and gems and no ghosts");
    const levels = {[LANES_ID]: {bestTimeMs: OLD_BEST_MS, fewestFalls: OLD_FALLS, bestMedal: MarbleMedal.Bronze, mostGems: OLD_GEMS}};
    const settings = {musicVolumePercent: OLD_MUSIC_PERCENT, effectsVolumePercent: FULL_PERCENT, tiltSensitivityPercent: FULL_PERCENT, invertTiltForward: false, uiSizePercent: FULL_PERCENT, fullscreen: false};
    const store = new MemorySaveDataStore([[PROGRESS_DOCUMENT.key, saveDocumentText(WITH_GEMS_VERSION, {levels, unlocked: [LANES_ID], settings})]]);
    const session = await startCellsMarble(store), {driver, world} = session;
    expect(await driver.titleLoaded(), "the title opens on a version 3 save");
    const progress = marbleProgressOf(world).data, lanes = progress.records.get(LANES_ID);
    expect(lanes?.bestTimeMs === OLD_BEST_MS && lanes.mostGems === OLD_GEMS && lanes.fewestFalls === OLD_FALLS && progress.unlocked.has(LANES_ID), `the records and gems survive (${JSON.stringify(lanes)})`);
    expect(progress.ghosts.size === NO_COUNT && world.resources.get(MarbleSettings).showGhost, "there are no ghosts and the ghost setting starts on");
    expect(await openSettingsFromTitle(session), "the settings open");
    driver.press(Key.Right);
    const saved = await savedDocument(session, store);
    expect(saved?.version === PROGRESS_DOCUMENT.version && saved.data.levels[LANES_ID]?.mostGems === OLD_GEMS && Object.keys(saved.data.ghosts ?? {}).length === NO_COUNT && saved.data.settings?.showGhost === true,
        `the next save writes version ${PROGRESS_DOCUMENT.version} with the old records (${JSON.stringify(saved?.data.levels)})`);
    session.world.stop();
}

function recordLine(recorder: GhostRecorder, frameMs: number, durationMs: number): GhostTrack | undefined {
    const units = Vec.alloc3();
    for (let ms = NO_MS; ms <= durationMs; ms += frameMs) recorder.record(ms, Vec.set3(units, ms * TEST_SPEED_UNITS_PER_MS, NO_MS, NO_MS));
    return recorder.trackOf(durationMs);
}

function checkFrameRateIndependence(race: GhostRace): void {
    log("--- recording samples by level time, not frames");
    const recorder = new GhostRecorder();
    recorder.begin(race);
    const slow = recordLine(recorder, SLOW_FRAME_MS, TEST_RUN_MS);
    recorder.begin(race);
    const fast = recordLine(recorder, FAST_FRAME_MS, TEST_RUN_MS);
    const same = slow !== undefined && fast !== undefined && slow.positionSteps.length === fast.positionSteps.length && slow.positionSteps.every((step, i) => step === fast.positionSteps[i]);
    expect(same, `30 and 144 frames per second record the same samples (${slow?.positionSteps.length} and ${fast?.positionSteps.length} steps)`);
    recorder.begin(race);
    expect(recordLine(recorder, SLOW_FRAME_MS, race.maxDurationMs + OVERLONG_EXTRA_MS) === undefined, `a run over ${secondsText(race.maxDurationMs)} s keeps no ghost`);
}

async function main(): Promise<void> {
    await checkRaces();
    await checkMigration();
    const session = await startCellsMarble(progressStore([], []));
    checkFrameRateIndependence(session.driver.config.ghostRace);
    session.world.stop();
    finishMarbleTest("marble ghost");
}

void main();

import {EntityQuery} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {Vec} from "../../../src/engine/math";
import {MemorySaveDataStore, saveDocumentText} from "../../../src/engine/saveData";
import {RenderMesh} from "../../../src/engine/rendering/3d";
import {formatHudText} from "../../../src/engine/ui";
import {MarbleMedal} from "../../../demo/marble/generated/config";
import {Backdrop, PlainFloor, Wall} from "../../../demo/marble/scripts/components";
import {firstLevelOfSet, levelSetOf} from "../../../demo/marble/scripts/levelSets";
import {LEVEL_NUMBER_OFFSET} from "../../../demo/marble/scripts/levels";
import {SwitchGate} from "../../../demo/marble/scripts/pieceComponents";
import {isLevelUnlocked, marbleProgressOf, medalFor} from "../../../demo/marble/scripts/progress";
import {noProgress, PROGRESS_DOCUMENT} from "../../../demo/marble/scripts/saveDocument";
import type {MarbleDriver, Waypoint} from "../../support/marble/driver";
import {gemCount} from "../../support/marble/effects";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {progressStore, record, startCellsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";
import {jumpWithoutTheSwitch, pressTheRampSwitch, pressTheTimedSwitch, raceUpTheRamp, WORLD3_PLAYS} from "../../support/marble/world3Routes";
import type {World3Play} from "../../support/marble/world3Routes";

const THIRD_WORLD = 2;
const SKI_JUMP_LEVEL = 15;
const HOURGLASS_LEVEL = 16;
const CITADEL_LEVEL = 17;
const NO_FALLS = 0;
const ONE_FALL = 1;
const NO_GEMS = 0;
const NO_RUNS = 0;
const FIRST_RUN = 1;
const ONE_COLOR = 1;
const CLEARED_LEVEL_MS = 30000;
const OLD_MARATHON_SPLIT_MS = 30000;
const SECONDS_DECIMALS = 1;
const MS_PER_SECOND = 1000;
const VAULT_GATE = "gateVault";
const KEEP_GATE = "gateKeep";
const NORTH_BULB: Waypoint = [0, 3.2];
const RAMP_FOOT: Waypoint = [0.6, -5];

function levelsBeforeWorld3(session: MarbleSession): readonly string[] {
    const {config} = session.driver;
    return config.levels.slice(0, firstLevelOfSet(config, THIRD_WORLD)).map(level => level.id);
}

async function everyLevelId(): Promise<readonly string[]> {
    const probe = await startCellsMarble(new MemorySaveDataStore()), ids = probe.driver.config.levels.map(level => level.id);
    probe.world.stop();
    return ids;
}

async function startLevel(levelIndex: number, unlocked: readonly string[]): Promise<MarbleSession> {
    const session = await startCellsMarble(progressStore([], unlocked));
    expect(await session.driver.startLevelFromTitle(levelIndex), `${session.driver.config.levels[levelIndex].name} starts from the title`);
    return session;
}

function secondsOf(driver: MarbleDriver): string {
    return (driver.state.elapsedMs / MS_PER_SECOND).toFixed(SECONDS_DECIMALS);
}

function gateOpen(world: DebugWorld, name: string): boolean {
    let open = false;
    new EntityQuery(world, [SwitchGate]).stream({read: {gate: SwitchGate}}, {includeEntity: true}).consume(row => {
        if (world.entityManager.nameOf(row.entity) === name) open = row.gate.open;
    });
    return open;
}

async function checkPlainRun(play: World3Play, levelIndex: number, unlocked: readonly string[]): Promise<void> {
    const session = await startLevel(levelIndex, unlocked), {driver} = session, {name, medalTimes} = driver.config.levels[levelIndex];
    const won = play.toCheckpoint(driver) && play.fromCheckpoint(driver);
    expect(won && driver.won && driver.state.falls === NO_FALLS, `the bot rolls through ${name} without a fall (${secondsOf(driver)} s, ${driver.state.falls} falls)`);
    expect(driver.state.gems === NO_GEMS, `no gem of ${name} lies on the plain route (${driver.state.gems})`);
    expect(medalFor(medalTimes, driver.state.elapsedMs) === MarbleMedal.Silver, `the bot's time earns silver on ${name}, gold takes a faster run`);
    session.world.stop();
}

async function checkGemRun(play: World3Play, levelIndex: number, unlocked: readonly string[]): Promise<void> {
    const session = await startLevel(levelIndex, unlocked), {driver} = session, {name, gemCount: total} = driver.config.levels[levelIndex];
    expect(gemCount(session.world) === total, `${name} holds ${total} gems`);
    const won = play.forGems(driver);
    expect(won && driver.won && driver.state.gems === total && driver.state.falls === NO_FALLS, `the bot collects every gem of ${name} on its way to the goal (${driver.state.gems}/${total}, ${secondsOf(driver)} s, ${driver.state.falls} falls)`);
    session.world.stop();
}

function rollOff(driver: MarbleDriver, edge: readonly Waypoint[]): boolean {
    const fallsBefore = driver.state.falls, fell = () => driver.state.falls > fallsBefore;
    driver.follow(edge, fell);
    driver.release();
    return driver.stepUntil(fell);
}

async function checkRespawn(play: World3Play, levelIndex: number, unlocked: readonly string[]): Promise<void> {
    const session = await startLevel(levelIndex, unlocked), {driver} = session, {name} = driver.config.levels[levelIndex];
    const start = Vec.alloc3(), checkpoint = Vec.alloc3();
    Vec.copy(start, driver.state.checkpointUnits);
    const reached = play.toCheckpoint(driver);
    Vec.copy(checkpoint, driver.state.checkpointUnits);
    expect(reached && !Vec.equals(start, checkpoint), `the bot reaches a checkpoint of ${name}`);
    expect(rollOff(driver, play.offTheEdge) && driver.state.falls === ONE_FALL && driver.marbleAt(checkpoint), `rolling off the edge of ${name} puts the marble back on that checkpoint`);
    expect(play.fromCheckpoint(driver) && driver.won && driver.state.falls === ONE_FALL, `the level can still be finished from there (${secondsOf(driver)} s)`);
    session.world.stop();
}

async function checkMissedSwitch(unlocked: readonly string[]): Promise<void> {
    log("--- jumping at the closed island gate drops the marble instead of trapping it");
    const session = await startLevel(SKI_JUMP_LEVEL, unlocked), {driver} = session, play = WORLD3_PLAYS[SKI_JUMP_LEVEL - firstLevelOfSet(driver.config, THIRD_WORLD)];
    expect(play.toCheckpoint(driver), "the bot lands the first jump");
    expect(jumpWithoutTheSwitch(driver), "it jumps at the island without pressing the switch");
    expect(driver.stepUntil(() => driver.state.falls === ONE_FALL) && !driver.won, "the closed gate keeps it out and it falls back to the checkpoint");
    session.world.stop();
}

async function checkMissedTimers(unlocked: readonly string[]): Promise<void> {
    log("--- a gate that closes too early can be opened again");
    const hourglass = await startLevel(HOURGLASS_LEVEL, unlocked), hourglassPlay = WORLD3_PLAYS[HOURGLASS_LEVEL - firstLevelOfSet(hourglass.driver.config, THIRD_WORLD)];
    expect(hourglassPlay.toCheckpoint(hourglass.driver) && pressTheTimedSwitch(hourglass.driver) && gateOpen(hourglass.world, VAULT_GATE), "the timed switch opens the vault of the Hourglass");
    expect(hourglass.driver.steerUntil(() => NORTH_BULB[0], () => NORTH_BULB[1], () => !gateOpen(hourglass.world, VAULT_GATE)), "waiting too long closes the vault");
    expect(hourglassPlay.fromCheckpoint(hourglass.driver) && hourglass.driver.won, "pressing the switch again still leads to the goal");
    hourglass.world.stop();

    const citadel = await startLevel(CITADEL_LEVEL, unlocked), citadelPlay = WORLD3_PLAYS[CITADEL_LEVEL - firstLevelOfSet(citadel.driver.config, THIRD_WORLD)];
    expect(citadelPlay.toCheckpoint(citadel.driver) && pressTheRampSwitch(citadel.driver) && gateOpen(citadel.world, KEEP_GATE), "the timed switch opens the keep of the Citadel");
    expect(citadel.driver.follow([RAMP_FOOT]) && citadel.driver.steerUntil(() => RAMP_FOOT[0], () => RAMP_FOOT[1], () => !gateOpen(citadel.world, KEEP_GATE)), "waiting too long closes the keep");
    expect(raceUpTheRamp(citadel.driver) && citadel.driver.won, "pressing the switch again still leads to the goal");
    citadel.world.stop();
}

function colorsOf(world: DebugWorld, components: readonly [typeof PlainFloor | typeof Wall | typeof Backdrop, typeof RenderMesh]): ReadonlySet<number> {
    const colors = new Set<number>();
    new EntityQuery(world, [...components], [SwitchGate]).stream({read: {mesh: RenderMesh}}).consume(row => void colors.add(row.mesh.color));
    return colors;
}

function onlyColor(colors: ReadonlySet<number>, color: number): boolean {
    return colors.size === ONE_COLOR && colors.has(color);
}

async function checkOlderSave(): Promise<void> {
    log("--- a save with the first two worlds cleared opens the third in its own palette");
    const probe = await startCellsMarble(new MemorySaveDataStore()), ids = levelsBeforeWorld3(probe);
    probe.world.stop();
    const cleared = record(ids[0], CLEARED_LEVEL_MS, NO_FALLS), records = new Map(ids.map(id => [id, {...cleared, id}]));
    const splitsMs = ids.map((_, index) => (index + LEVEL_NUMBER_OFFSET) * OLD_MARATHON_SPLIT_MS);
    const oldRun = {timeMs: ids.length * OLD_MARATHON_SPLIT_MS, falls: NO_FALLS, gems: NO_GEMS, run: FIRST_RUN, splitsMs};
    const data = {...noProgress(), records, unlocked: new Set(ids.slice(LEVEL_NUMBER_OFFSET)), marathonRuns: [oldRun]};
    const session = await startCellsMarble(new MemorySaveDataStore([[PROGRESS_DOCUMENT.key, saveDocumentText(PROGRESS_DOCUMENT.version, PROGRESS_DOCUMENT.write!(data))]]));
    const {driver, world} = session, {config} = driver, progress = marbleProgressOf(world).data, firstOfWorld3 = firstLevelOfSet(config, THIRD_WORLD);
    expect(await driver.titleLoaded() && driver.state.levelIndex === firstOfWorld3, `the title opens on ${config.levels[firstOfWorld3].name}`);
    expect(session.screen().includes(formatHudText(config.title.setHeadingText, {name: config.levelSets[THIRD_WORLD].name})), "the title shows the third world");
    expect(isLevelUnlocked(config, progress, firstOfWorld3) && !isLevelUnlocked(config, progress, firstOfWorld3 + LEVEL_NUMBER_OFFSET), "its first level is open, the next is still locked");
    expect(progress.marathonRuns.length === NO_RUNS, `a marathon over the first two worlds is not kept as a record (${progress.marathonRuns.length})`);
    expect(await driver.startLevelFromTitle(firstOfWorld3) && levelSetOf(config, driver.state.levelIndex) === THIRD_WORLD, "its first level starts");
    const {palette} = config.levelSets[THIRD_WORLD];
    expect(onlyColor(colorsOf(world, [PlainFloor, RenderMesh]), palette.floorColor) && onlyColor(colorsOf(world, [Wall, RenderMesh]), palette.wallColor)
        && onlyColor(colorsOf(world, [Backdrop, RenderMesh]), palette.backdropTint), "floors, walls and backdrop take the third world's palette");
    world.stop();
}

async function main(): Promise<void> {
    const ids = await everyLevelId(), firstOfWorld3 = ids.length - WORLD3_PLAYS.length;
    for (const [slot, play] of WORLD3_PLAYS.entries()) {
        const levelIndex = firstOfWorld3 + slot;
        log(`--- level ${levelIndex + LEVEL_NUMBER_OFFSET}: a plain run, a run for the gems and a run with a fall`);
        await checkPlainRun(play, levelIndex, ids);
        await checkGemRun(play, levelIndex, ids);
        await checkRespawn(play, levelIndex, ids);
    }
    await checkMissedSwitch(ids);
    await checkMissedTimers(ids);
    await checkOlderSave();
    finishMarbleTest("marble world 3");
}

void main();

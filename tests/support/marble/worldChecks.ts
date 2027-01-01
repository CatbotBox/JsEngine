import {EntityQuery} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {Vec} from "../../../src/engine/math";
import {MemorySaveDataStore, saveDocumentText} from "../../../src/engine/saveData";
import type {Color} from "../../../src/engine/rendering";
import {RenderMesh} from "../../../src/engine/rendering/3d";
import {formatHudText} from "../../../src/engine/ui";
import {MarbleMedal} from "../../../demo/marble/generated/resources";
import {Backdrop, PlainFloor, Wall} from "../../../demo/marble/scripts/components";
import {firstLevelOfSet, levelSetOf} from "../../../demo/marble/scripts/levelSets";
import {LEVEL_NUMBER_OFFSET} from "../../../demo/marble/scripts/levels";
import {SwitchGate} from "../../../demo/marble/scripts/pieceComponents";
import {isLevelUnlocked, marbleProgressOf, medalFor} from "../../../demo/marble/scripts/progress";
import {noProgress, PROGRESS_DOCUMENT} from "../../../demo/marble/scripts/saveDocument";
import type {MarbleDriver, Waypoint} from "./driver";
import {gemCount} from "./effects";
import {expect, log} from "./report";
import {progressStore, record, startCellsMarble} from "./session";
import type {MarbleSession} from "./session";
import type {WorldPlay} from "./worldPlays";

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

export async function everyLevelId(): Promise<readonly string[]> {
    const probe = await startCellsMarble(new MemorySaveDataStore()), ids = probe.driver.config.levels.map(level => level.id);
    probe.world.stop();
    return ids;
}

export async function startLevel(levelIndex: number, unlocked: readonly string[]): Promise<MarbleSession> {
    const session = await startCellsMarble(progressStore([], unlocked));
    expect(await session.driver.startLevelFromTitle(levelIndex), `${session.driver.config.levels[levelIndex].name} starts from the title`);
    return session;
}

function secondsOf(driver: MarbleDriver): string {
    return (driver.state.elapsedMs / MS_PER_SECOND).toFixed(SECONDS_DECIMALS);
}

async function checkPlainRun(play: WorldPlay, levelIndex: number, unlocked: readonly string[]): Promise<void> {
    const session = await startLevel(levelIndex, unlocked), {driver} = session, {name, medalTimes} = driver.config.levels[levelIndex];
    const won = play.toCheckpoint(driver) && play.fromCheckpoint(driver);
    expect(won && driver.won && driver.state.falls === NO_FALLS, `the bot rolls through ${name} without a fall (${secondsOf(driver)} s, ${driver.state.falls} falls)`);
    expect(driver.state.gems === NO_GEMS, `no gem of ${name} lies on the plain route (${driver.state.gems})`);
    expect(medalFor(medalTimes, driver.state.elapsedMs) === MarbleMedal.Silver, `the bot's time earns silver on ${name}, gold takes a faster run`);
    session.world.stop();
}

async function checkGemRun(play: WorldPlay, levelIndex: number, unlocked: readonly string[]): Promise<void> {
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

async function checkRespawn(play: WorldPlay, levelIndex: number, unlocked: readonly string[]): Promise<void> {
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

export async function checkEveryLevel(plays: readonly WorldPlay[], levelSet: number, unlocked: readonly string[]): Promise<void> {
    const probe = await startCellsMarble(new MemorySaveDataStore()), firstOfWorld = firstLevelOfSet(probe.driver.config, levelSet);
    probe.world.stop();
    for (const [slot, play] of plays.entries()) {
        const levelIndex = firstOfWorld + slot;
        log(`--- level ${levelIndex + LEVEL_NUMBER_OFFSET}: a plain run, a run for the gems and a run with a fall`);
        await checkPlainRun(play, levelIndex, unlocked);
        await checkGemRun(play, levelIndex, unlocked);
        await checkRespawn(play, levelIndex, unlocked);
    }
}

function colorsOf(world: DebugWorld, components: readonly [typeof PlainFloor | typeof Wall | typeof Backdrop, typeof RenderMesh]): ReadonlySet<Color> {
    const colors = new Set<Color>();
    new EntityQuery(world, [...components], [SwitchGate]).stream({read: {mesh: RenderMesh}}).consume(row => void colors.add(row.mesh.color));
    return colors;
}

function onlyColor(colors: ReadonlySet<Color>, color: Color): boolean {
    return colors.size === ONE_COLOR && colors.has(color);
}

export async function checkOlderSave(levelSet: number): Promise<void> {
    log("--- a save with every earlier world cleared opens this one in its own palette");
    const probe = await startCellsMarble(new MemorySaveDataStore()), ids = probe.driver.config.levels.slice(0, firstLevelOfSet(probe.driver.config, levelSet)).map(level => level.id);
    probe.world.stop();
    const cleared = record(ids[0], CLEARED_LEVEL_MS, NO_FALLS), records = new Map(ids.map(id => [id, {...cleared, id}]));
    const splitsMs = ids.map((_, index) => (index + LEVEL_NUMBER_OFFSET) * OLD_MARATHON_SPLIT_MS);
    const oldRun = {timeMs: ids.length * OLD_MARATHON_SPLIT_MS, falls: NO_FALLS, gems: NO_GEMS, run: FIRST_RUN, splitsMs};
    const data = {...noProgress(), records, unlocked: new Set(ids.slice(LEVEL_NUMBER_OFFSET)), marathonRuns: [oldRun]};
    const session = await startCellsMarble(new MemorySaveDataStore([[PROGRESS_DOCUMENT.key, saveDocumentText(PROGRESS_DOCUMENT.version, PROGRESS_DOCUMENT.write!(data))]]));
    const {driver, world} = session, {config} = driver, progress = marbleProgressOf(world).data, firstOfWorld = firstLevelOfSet(config, levelSet);
    expect(await driver.titleLoaded() && driver.state.levelIndex === firstOfWorld, `the title opens on ${config.levels[firstOfWorld].name}`);
    expect(driver.openLevelsPage() && session.screen().includes(formatHudText(config.title.setHeadingText, {name: config.levelSets[levelSet].name})), "the Levels page opens on that world");
    expect(isLevelUnlocked(config, progress, firstOfWorld) && !isLevelUnlocked(config, progress, firstOfWorld + LEVEL_NUMBER_OFFSET), "its first level is open, the next is still locked");
    expect(progress.marathonRuns.length === NO_RUNS, `a marathon over the earlier worlds is not kept as a record (${progress.marathonRuns.length})`);
    expect(await driver.startLevelFromTitle(firstOfWorld) && levelSetOf(config, driver.state.levelIndex) === levelSet, "its first level starts");
    const {palette} = config.levelSets[levelSet];
    expect(onlyColor(colorsOf(world, [PlainFloor, RenderMesh]), palette.floorColor) && onlyColor(colorsOf(world, [Wall, RenderMesh]), palette.wallColor)
        && onlyColor(colorsOf(world, [Backdrop, RenderMesh]), palette.backdropTint), "floors, walls and backdrop take that world's palette");
    world.stop();
}

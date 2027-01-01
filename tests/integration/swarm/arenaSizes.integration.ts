import {App, EntityQuery} from "../../../src/engine/core";
import type {DebugWorld, Entity} from "../../../src/engine/core";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {Key} from "../../../src/engine/input";
import {expect, finishSwarmTest, log} from "../../support/swarm/report";
import {MemoryPixelPresenter, PixelRenderSettings} from "../../../src/backends/pixels";
import type {PixelPresenterSize} from "../../../src/backends/pixels";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {startCellsDemo, startPixelsDemo, SWARM_PROJECT} from "../../support/demoProjects";
import {Enemy} from "../../../demo/swarm/scripts/enemies/enemyComponents";
import {SwarmArenaFrame} from "../../../demo/swarm/scripts/arena/arenaComponents";
import {SwarmConfig, SwarmPhase, SwarmRunOptions} from "../../../demo/swarm/generated/resources";
import {difficultyAt} from "../../../demo/swarm/scripts/flow/runOptions";
import {UiSize} from "../../../src/engine/ui";
import {pendingWorkSettled} from "../../support/demoFrameHashScripts";
import {rampStepsAt, waveCurveValueAt} from "../../../demo/swarm/scripts/waves/waveCurves";
import {HALF} from "../../../src/engine/math/units";
import {FULL_ARENA_SCALE, scaledEnemyCount, SwarmArena} from "../../../demo/swarm/scripts/arena/arena";
import {projectPlatform, SwarmDriver} from "../../support/swarm/driver";
import {KEEP_LAST_FRAME, NO_KEYS, SAFE_LIVES, SETTLE_FRAMES, UNIT_DECIMALS} from "../../support/swarm/testConstants";
import {positionsOf} from "../../support/swarm/entities";

const REFERENCE_PIXEL_SIZE: PixelPresenterSize = {widthPx: 1280, heightPx: 720};
const FULL_HD_PIXEL_SIZE: PixelPresenterSize = {widthPx: 1920, heightPx: 1080};
const LAPTOP_PIXEL_SIZE: PixelPresenterSize = {widthPx: 1366, heightPx: 768};
const LARGE_TERMINAL_SIZE = {columns: 200, rows: 61};
const SMALL_TERMINAL_SIZE = {columns: 80, rows: 24};
const REFERENCE_PIXELS_PER_SCREEN_UNIT = 8;
const FULL_HD_PIXELS_PER_SCREEN_UNIT = 12;
const ARENA_SAMPLE_WAVE = 4;
const ARENA_SAMPLE_SPAWNS = 8;
const NO_MASK_UNITS = 0;

interface ArenaSample {
    readonly label: string;
    readonly widthUnits: number;
    readonly heightUnits: number;
    readonly fullWidthUnits: number;
    readonly fullHeightUnits: number;
    readonly unscaledEnemyCount: number;
    readonly enemyCountScale: number;
    readonly waveEnemyTarget: number;
    readonly firstSpawns: string;
    readonly leftMaskUnits: number;
    readonly topMaskUnits: number;
    readonly pixelsPerScreenUnit: number | undefined;
}

function describeArena(sample: ArenaSample): string {
    return `${sample.label}: arena ${sample.widthUnits}x${sample.heightUnits}, wave ${ARENA_SAMPLE_WAVE} sends ${sample.waveEnemyTarget}`;
}

async function sampleArenaWave(label: string, world: DebugWorld, afterStep: () => void): Promise<ArenaSample> {
    const driver = new SwarmDriver(world, afterStep);
    const state = driver.state, config = world.resources.get(SwarmConfig), waves = config.waves;
    driver.step(SETTLE_FRAMES);
    driver.tap(Key.Enter);
    driver.step();
    await pendingWorkSettled();
    driver.runUntil(() => state.phase === SwarmPhase.Playing, () => driver.hold(NO_KEYS));
    state.wave = ARENA_SAMPLE_WAVE;
    state.lives = SAFE_LIVES;
    state.intermissionRemainingMs = waves.intermissionMs;
    driver.runUntil(() => driver.enemyCount() >= ARENA_SAMPLE_SPAWNS, () => driver.hold(NO_KEYS));
    const arena = world.resources.get(SwarmArena), entities = world.entityManager;
    const frames = new EntityQuery(world, [SwarmArenaFrame]);
    const frame = frames.tryGetSingleton({frame: SwarmArenaFrame})?.frame;
    frames.dispose();
    const maskSize = (entity: Entity | undefined) => entity === undefined ? undefined : entities.getComponent<UiSize>(entity, UiSize);
    const sample: ArenaSample = {
        label, widthUnits: arena.halfWidthUnits / HALF, heightUnits: arena.halfHeightUnits / HALF, fullWidthUnits: config.arena.widthUnits, fullHeightUnits: config.arena.heightUnits,
        unscaledEnemyCount: waveCurveValueAt(waves.enemyCount, rampStepsAt(waves, ARENA_SAMPLE_WAVE)) * difficultyAt(config, world.resources.get(SwarmRunOptions).difficulty).enemyCountMultiplier,
        enemyCountScale: arena.enemyCountScale, waveEnemyTarget: state.waveEnemyTarget, firstSpawns: positionsOf(world, Enemy).join(" "),
        leftMaskUnits: maskSize(frame?.left)?.width ?? NO_MASK_UNITS, topMaskUnits: maskSize(frame?.top)?.height ?? NO_MASK_UNITS,
        pixelsPerScreenUnit: world.resources.tryGet(PixelRenderSettings)?.pixelsPerScreenUnitX,
    };
    world.stop();
    return sample;
}

async function pixelArenaSample(size: PixelPresenterSize): Promise<ArenaSample> {
    const presenter = new MemoryPixelPresenter(size);
    const world = new App({platform: projectPlatform()}).createDebugWorld();
    await startPixelsDemo(world, presenter, SWARM_PROJECT);
    return sampleArenaWave(`${size.widthPx}x${size.heightPx} px`, world, () => presenter.frames.splice(0, presenter.frames.length - KEEP_LAST_FRAME));
}

async function cellArenaSample(size: {columns: number, rows: number}): Promise<ArenaSample> {
    const terminal = new MemoryTerminal(size);
    const world = new App({platform: projectPlatform()}).createDebugWorld();
    await startCellsDemo(world, new AnsiCellPresenter(terminal), SWARM_PROJECT);
    return sampleArenaWave(`${size.columns}x${size.rows} cells`, world, () => terminal.clear());
}

async function runArenaSizes(): Promise<void> {
    log("--- Swarm arena sizes");
    const reference = await pixelArenaSample(REFERENCE_PIXEL_SIZE);
    const fullHd = await pixelArenaSample(FULL_HD_PIXEL_SIZE);
    const laptop = await pixelArenaSample(LAPTOP_PIXEL_SIZE);
    const largeTerminal = await cellArenaSample(LARGE_TERMINAL_SIZE);
    const smallTerminal = await cellArenaSample(SMALL_TERMINAL_SIZE);
    expect(reference.widthUnits === reference.fullWidthUnits && reference.heightUnits === reference.fullHeightUnits && reference.enemyCountScale === FULL_ARENA_SCALE
        && reference.waveEnemyTarget === Math.round(reference.unscaledEnemyCount) && reference.pixelsPerScreenUnit === REFERENCE_PIXELS_PER_SCREEN_UNIT,
        `a 1280x720 page plays the full ${reference.fullWidthUnits}x${reference.fullHeightUnits} arena unscaled at ${reference.pixelsPerScreenUnit} px per unit (${describeArena(reference)})`);
    for (const sample of [fullHd, laptop, largeTerminal]) {
        expect(sample.widthUnits === reference.widthUnits && sample.heightUnits === reference.heightUnits && sample.waveEnemyTarget === reference.waveEnemyTarget
            && sample.firstSpawns === reference.firstSpawns,
            `the same seed plays the same wave ${ARENA_SAMPLE_WAVE} on a larger screen (${describeArena(sample)}; ${describeArena(reference)})`);
    }
    expect(fullHd.pixelsPerScreenUnit === FULL_HD_PIXELS_PER_SCREEN_UNIT && fullHd.leftMaskUnits === NO_MASK_UNITS && fullHd.topMaskUnits === NO_MASK_UNITS,
        `full HD zooms to ${fullHd.pixelsPerScreenUnit} px per unit and fills the screen with the arena (${fullHd.leftMaskUnits} and ${fullHd.topMaskUnits} units of mask)`);
    expect(laptop.pixelsPerScreenUnit === REFERENCE_PIXELS_PER_SCREEN_UNIT && laptop.leftMaskUnits > NO_MASK_UNITS && laptop.topMaskUnits > NO_MASK_UNITS,
        `1366x768 keeps whole pixels and masks the space around the arena (${laptop.leftMaskUnits} units left, ${laptop.topMaskUnits} top)`);
    expect(largeTerminal.leftMaskUnits > NO_MASK_UNITS && largeTerminal.topMaskUnits > NO_MASK_UNITS,
        `a terminal larger than the arena frames it (${largeTerminal.leftMaskUnits} columns left, ${largeTerminal.topMaskUnits} rows top)`);
    const smallExpected = scaledEnemyCount(smallTerminal.unscaledEnemyCount, smallTerminal.enemyCountScale);
    expect(smallTerminal.widthUnits < reference.widthUnits && smallTerminal.heightUnits < reference.heightUnits && smallTerminal.enemyCountScale < FULL_ARENA_SCALE
        && smallTerminal.waveEnemyTarget === smallExpected && smallTerminal.waveEnemyTarget < reference.waveEnemyTarget && smallTerminal.leftMaskUnits === NO_MASK_UNITS,
        `an 80x24 terminal plays the arena it has with fewer enemies (${describeArena(smallTerminal)}, expected ${smallExpected}, x${smallTerminal.enemyCountScale.toFixed(UNIT_DECIMALS)})`);
}

async function main(): Promise<void> {
    await runArenaSizes();
    finishSwarmTest("swarm arena sizes");
}

void main();

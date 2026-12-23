import {commandBufferOf} from "../../src/engine/core";
import {Random} from "../../src/engine/math";
import {worldSceneLoading} from "../../src/engine/scene";
import {FixedCalendarDate} from "../../src/engine/saveData";
import {SparkleShape} from "../../demo/marble/generated/config";
import type {SparkleBurst} from "../../demo/marble/generated/config";
import {spawnSparkles} from "../../demo/marble/scripts/sparkles";
import {SwarmConfig} from "../../demo/swarm/generated/config";
import {spawnSparks} from "../../demo/swarm/scripts/combat/combatEffects";
import {ALL_BACKENDS} from "./benchOutput";
import type {BenchBackend} from "./benchOutput";
import {FRAME_MS, openDemo} from "./benchScene";
import type {BenchRun, BenchScene} from "./benchScene";

const PARTICLES = 10_000;
const SEED = 20261224;
const TITLE_FRAMES = 30;
const MIN_LIFETIME_MS = 500;
const MAX_LIFETIME_MS = 1500;
const MEAN_LIFETIME_FRAMES = (MIN_LIFETIME_MS + MAX_LIFETIME_MS) / 2 / FRAME_MS;
const FIELD_HALF_WIDTH_UNITS = 40;
const FIELD_HALF_HEIGHT_UNITS = 20;
const REACH_UNITS = 6;
const MARBLE_DATE = "2026-11-16";

const SPARKLE_FIELD_HALF_UNITS = 6;
const SPARKLE_BURST: SparkleBurst = {
    shape: SparkleShape.Fountain,
    count: 1,
    minSpeedUnitsPerSecond: 1,
    maxSpeedUnitsPerSecond: 3,
    minUpSpeedUnitsPerSecond: 2,
    maxUpSpeedUnitsPerSecond: 6,
    minLifetimeMs: MIN_LIFETIME_MS,
    maxLifetimeMs: MAX_LIFETIME_MS,
    minSizeUnits: 0.05,
    maxSizeUnits: 0.15,
    colors: [],
};

function perFrame(alive: number): number {
    return Math.round(alive / MEAN_LIFETIME_FRAMES);
}

async function startSparks(backend: BenchBackend, alive: number = PARTICLES): Promise<BenchRun> {
    const game = await openDemo({demo: "swarm", backend}), {world} = game, random = new Random(SEED);
    await game.run(TITLE_FRAMES);
    const sparks = {...world.resources.get(SwarmConfig).sparks, minLifetimeMs: MIN_LIFETIME_MS, maxLifetimeMs: MAX_LIFETIME_MS};
    return {
        game,
        beforeFrame: () => {
            const buffer = commandBufferOf(world);
            for (let n = 0; n < perFrame(alive); n++) {
                spawnSparks(buffer, world, sparks, random.between(-FIELD_HALF_WIDTH_UNITS, FIELD_HALF_WIDTH_UNITS), random.between(-FIELD_HALF_HEIGHT_UNITS, FIELD_HALF_HEIGHT_UNITS), 1, REACH_UNITS);
            }
        },
    };
}

async function startSparkles(backend: BenchBackend, alive: number = PARTICLES): Promise<BenchRun> {
    const game = await openDemo({demo: "marble", backend, prepare: async world => {
        world.resources.insert(new FixedCalendarDate()).text = MARBLE_DATE;
    }});
    const {world} = game, random = new Random(SEED);
    await game.runUntil(() => !worldSceneLoading(world), "Marble's title");
    await game.run(TITLE_FRAMES);
    const between = (): number => random.between(-SPARKLE_FIELD_HALF_UNITS, SPARKLE_FIELD_HALF_UNITS);
    return {
        game,
        beforeFrame: () => {
            for (let n = 0; n < perFrame(alive); n++) spawnSparkles(world, SPARKLE_BURST, {xUnits: between(), yUnits: 0, zUnits: between()});
        },
    };
}

export const PARTICLE_SCENES: readonly BenchScene[] = [
    {name: "sparks", backends: ALL_BACKENDS, crowd: PARTICLES, start: startSparks},
    {name: "sparkles", backends: ALL_BACKENDS, crowd: PARTICLES, start: startSparkles},
];

import {Random, Vec} from "../../src/engine/math";
import {ParticleEffect, ParticleRange, ParticleStart, particlesOf} from "../../src/engine/particles";
import {worldSceneLoading} from "../../src/engine/scene";
import {FixedCalendarDate} from "../../src/engine/saveData";
import {MarbleConfig} from "../../demo/marble/generated/resources";
import {SwarmConfig} from "../../demo/swarm/generated/resources";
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
const SLOWEST_UNITS_PER_SECOND = 3;
const FASTEST_UNITS_PER_SECOND = 9;
const MOST_ALIVE = 20_000;
const MARBLE_DATE = "2026-11-16";

const SPARKLE_FIELD_HALF_UNITS = 6;
const SLOWEST_SPARKLE = 1;
const FASTEST_SPARKLE = 3;
const LEAST_RISE = 2;
const MOST_RISE = 6;
const SMALLEST_SPARKLE = 0.05;
const LARGEST_SPARKLE = 0.15;

function perFrame(alive: number): number {
    return Math.round(alive / MEAN_LIFETIME_FRAMES);
}

async function startSparks(backend: BenchBackend, alive: number = PARTICLES): Promise<BenchRun> {
    const game = await openDemo({demo: "swarm", backend}), {world} = game, random = new Random(SEED);
    await game.run(TITLE_FRAMES);
    const start = Object.assign(new ParticleStart(), {speedUnitsPerSecond: new ParticleRange(SLOWEST_UNITS_PER_SECOND, FASTEST_UNITS_PER_SECOND)});
    const layer = {...world.resources.get(SwarmConfig).effects.shipDestroyed!.layers[0], burst: 1, lifetimeMs: new ParticleRange(MIN_LIFETIME_MS, MAX_LIFETIME_MS), start, forces: undefined};
    const sparks = Object.assign(new ParticleEffect(), {maxPerLayer: MOST_ALIVE, layers: [layer]});
    return {
        game,
        beforeFrame: () => {
            for (let n = 0; n < perFrame(alive); n++) {
                particlesOf(world).burst(sparks, random.between(-FIELD_HALF_WIDTH_UNITS, FIELD_HALF_WIDTH_UNITS), random.between(-FIELD_HALF_HEIGHT_UNITS, FIELD_HALF_HEIGHT_UNITS));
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
    const goal = world.resources.get(MarbleConfig).goalCelebration.burst!.layers[0], lifetimeMs = new ParticleRange(MIN_LIFETIME_MS, MAX_LIFETIME_MS), scale = new ParticleRange(SMALLEST_SPARKLE, LARGEST_SPARKLE);
    const start = Object.assign(new ParticleStart(), goal.start, {
        speedUnitsPerSecond: new ParticleRange(SLOWEST_SPARKLE, FASTEST_SPARKLE), minDriftUnitsPerSecond: Vec.alloc3(0, LEAST_RISE), maxDriftUnitsPerSecond: Vec.alloc3(0, MOST_RISE),
    });
    const sparkles = Object.assign(new ParticleEffect(), {maxPerLayer: MOST_ALIVE, layers: [{...goal, burst: 1, lifetimeMs, scale, start}]});
    const between = (): number => random.between(-SPARKLE_FIELD_HALF_UNITS, SPARKLE_FIELD_HALF_UNITS);
    return {
        game,
        beforeFrame: () => {
            for (let n = 0; n < perFrame(alive); n++) particlesOf(world).burst(sparkles, between(), 0, between());
        },
    };
}

export const PARTICLE_SCENES: readonly BenchScene[] = [
    {name: "sparks", backends: ALL_BACKENDS, crowd: PARTICLES, start: startSparks},
    {name: "sparkles", backends: ALL_BACKENDS, crowd: PARTICLES, start: startSparkles},
];

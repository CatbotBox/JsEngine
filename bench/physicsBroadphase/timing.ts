import {median} from "../_harness";
import type {Broadphase} from "./broadphase";
import type {Scene, SceneSpec} from "./scenes";
import {PHASE_COUNT, PHASE_PAIRS, TickRunner} from "./tickRunner";

const MIN_SAMPLE_MS = 50;
const MIN_TICKS_PER_SAMPLE = 60;
const CALIBRATION_WARMUP_TICKS = 2;
const CALIBRATION_TICKS = 5;
const FULL_SCALE = 1;
const BLOCKING_GC = true;
const TICKS_PER_HUNDRED = 100;

export interface ContenderResult {
    readonly name: string;
    readonly phaseMedianMs: number[];
    readonly totalMedianMs: number;
    readonly noPairsMedianMs: number;
    readonly pairsPerTick: number;
    readonly rebuildsPer100Ticks: number;
    readonly refitMeanMsOrNaN: number;
}

export interface SceneResult {
    readonly spec: SceneSpec;
    readonly itemCount: number;
    readonly ticksPerSample: number;
    readonly contenders: ContenderResult[];
}

interface Sample {
    readonly phaseMs: number[];
    readonly totalMs: number;
    readonly noPairsMs: number;
}

class RunTotals {
    public ticks = 0;
    public pairs = 0;
    public fullBuilds = 0;
    public refitTicks = 0;
    public refitMs = 0;

    public add(runner: TickRunner): void {
        this.ticks += runner.ticks;
        this.pairs += runner.pairTotal;
        this.fullBuilds += runner.fullBuilds;
        this.refitTicks += runner.refitTicks;
        this.refitMs += runner.refitMs;
    }
}

function collectGarbage(): void {
    (globalThis as { Bun?: { gc(force: boolean): void } }).Bun?.gc(BLOCKING_GC);
}

function sample(scene: Scene, broadphase: Broadphase, runner: TickRunner, ticks: number): Sample {
    runner.reset();
    collectGarbage();
    for (let t = 0; t < ticks; t++) runner.tick(scene, broadphase);
    const phaseMs = Array.from(runner.phaseMs, ms => ms / ticks);
    const totalMs = phaseMs.reduce((a, b) => a + b, 0);
    return {phaseMs, totalMs, noPairsMs: totalMs - phaseMs[PHASE_PAIRS]};
}

function calibratedTicks(spec: SceneSpec, contenders: Broadphase[], runner: TickRunner): number {
    let fastestMs = Infinity;
    for (const contender of contenders) {
        const scene = spec.create(FULL_SCALE);
        for (let t = 0; t < CALIBRATION_WARMUP_TICKS; t++) runner.tick(scene, contender);
        fastestMs = Math.min(fastestMs, sample(scene, contender, runner, CALIBRATION_TICKS).totalMs);
    }
    return Math.max(MIN_TICKS_PER_SAMPLE, Math.ceil(MIN_SAMPLE_MS / fastestMs));
}

function resultOf(name: string, samples: Sample[], totals: RunTotals): ContenderResult {
    const phaseMedianMs: number[] = [];
    for (let phase = 0; phase < PHASE_COUNT; phase++) phaseMedianMs.push(median(samples.map(s => s.phaseMs[phase])));
    return {
        name,
        phaseMedianMs,
        totalMedianMs: median(samples.map(s => s.totalMs)),
        noPairsMedianMs: median(samples.map(s => s.noPairsMs)),
        pairsPerTick: totals.pairs / totals.ticks,
        rebuildsPer100Ticks: totals.fullBuilds * TICKS_PER_HUNDRED / totals.ticks,
        refitMeanMsOrNaN: totals.refitMs / totals.refitTicks,
    };
}

export function timeScene(spec: SceneSpec, contenders: Broadphase[], rounds: number): SceneResult {
    const runner = new TickRunner();
    const ticks = calibratedTicks(spec, contenders, runner);
    const scenes = contenders.map(() => spec.create(FULL_SCALE));
    contenders.forEach((contender, c) => sample(scenes[c], contender, runner, ticks));
    const samples: Sample[][] = contenders.map(() => []);
    const totals = contenders.map(() => new RunTotals());
    for (let round = 0; round < rounds; round++) {
        contenders.forEach((contender, c) => {
            samples[c].push(sample(scenes[c], contender, runner, ticks));
            totals[c].add(runner);
        });
    }
    const results = contenders.map((contender, c) => resultOf(contender.name, samples[c], totals[c]));
    return {spec, itemCount: scenes[0].set.count, ticksPerSample: ticks, contenders: results};
}

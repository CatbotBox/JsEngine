import {Vec} from "@jsengine/engine/math";
import type {ReadonlyVec} from "@jsengine/engine/math";
import type {GhostRace} from "../generated/resources";
import {AXES_PER_SAMPLE} from "./ghostTrack";
import type {GhostTrack} from "./ghostTrack";

const NO_SAMPLES = 0;
const NO_MS = 0;
const FIRST_SAMPLE = 0;
const NEXT_SAMPLE = 1;
const WHOLE = 1;
const X_AXIS = 0;
const Y_AXIS = 1;
const Z_AXIS = 2;
const LOWEST_STEP = -32768;
const HIGHEST_STEP = 32767;

function stepOf(units: number, stepUnits: number): number {
    return Math.max(LOWEST_STEP, Math.min(HIGHEST_STEP, Math.round(units / stepUnits)));
}

export class GhostRecorder {
    private readonly _splits = new Map<string, number>();
    private readonly _previousUnits = Vec.alloc3();
    private _steps = new Int16Array(NO_SAMPLES);
    private _sampleCount = NO_SAMPLES;
    private _previousMs = NO_MS;
    private _sampleIntervalMs = NO_MS;
    private _positionStepUnits = NO_MS;
    private _maxDurationMs = NO_MS;
    private _overflowed = false;
    private _started = false;

    public get sampleCount(): number {
        return this._sampleCount;
    }

    public begin(config: GhostRace): void {
        const capacity = (Math.floor(config.maxDurationMs / config.sampleIntervalMs) + NEXT_SAMPLE) * AXES_PER_SAMPLE;
        if (this._steps.length !== capacity) this._steps = new Int16Array(capacity);
        this._sampleIntervalMs = config.sampleIntervalMs;
        this._positionStepUnits = config.positionStepUnits;
        this._maxDurationMs = config.maxDurationMs;
        this._sampleCount = NO_SAMPLES;
        this._previousMs = NO_MS;
        this._overflowed = false;
        this._started = false;
        this._splits.clear();
    }

    public record(elapsedMs: number, marbleUnits: ReadonlyVec<3>): void {
        if (this._sampleIntervalMs === NO_MS || this._overflowed) return;
        if (!this._started || elapsedMs < this._previousMs) this.rewindTo(elapsedMs, marbleUnits);
        const spanMs = elapsedMs - this._previousMs;
        for (let sampleMs = this._sampleCount * this._sampleIntervalMs; sampleMs <= elapsedMs; sampleMs = this._sampleCount * this._sampleIntervalMs) {
            if (this._sampleCount * AXES_PER_SAMPLE >= this._steps.length) {
                this._overflowed = true;
                return;
            }
            this.writeSample(spanMs > NO_MS ? (sampleMs - this._previousMs) / spanMs : WHOLE, marbleUnits);
        }
        this._previousMs = elapsedMs;
        Vec.copy(this._previousUnits, marbleUnits);
    }

    public noteSplit(checkpointName: string, elapsedMs: number): boolean {
        if (this._splits.has(checkpointName)) return false;
        this._splits.set(checkpointName, elapsedMs);
        return true;
    }

    public trackOf(durationMs: number): GhostTrack | undefined {
        if (this._overflowed || this._sampleCount === NO_SAMPLES || durationMs > this._maxDurationMs) return undefined;
        return {
            durationMs,
            sampleIntervalMs: this._sampleIntervalMs,
            positionStepUnits: this._positionStepUnits,
            positionSteps: this._steps.slice(FIRST_SAMPLE, this._sampleCount * AXES_PER_SAMPLE),
            splits: new Map(this._splits),
        };
    }

    private rewindTo(elapsedMs: number, marbleUnits: ReadonlyVec<3>): void {
        this._started = true;
        this._sampleCount = Math.min(this._sampleCount, Math.ceil(elapsedMs / this._sampleIntervalMs));
        this._previousMs = elapsedMs;
        Vec.copy(this._previousUnits, marbleUnits);
    }

    private writeSample(fraction: number, marbleUnits: ReadonlyVec<3>): void {
        const at = this._sampleCount * AXES_PER_SAMPLE, step = this._positionStepUnits, previous = this._previousUnits;
        this._steps[at + X_AXIS] = stepOf(Vec.x(previous) + (Vec.x(marbleUnits) - Vec.x(previous)) * fraction, step);
        this._steps[at + Y_AXIS] = stepOf(Vec.y(previous) + (Vec.y(marbleUnits) - Vec.y(previous)) * fraction, step);
        this._steps[at + Z_AXIS] = stepOf(Vec.z(previous) + (Vec.z(marbleUnits) - Vec.z(previous)) * fraction, step);
        this._sampleCount++;
    }
}

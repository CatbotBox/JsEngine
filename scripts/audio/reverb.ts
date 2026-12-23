import {RENDER_RATE_HZ, samplesIn} from "./renderRate";
import {FilterMode, StateVariableFilter} from "./filters";
import {StereoBuffer} from "./stereoBuffer";

export interface RoomSettings {
    readonly decaySeconds: number;
    readonly size: number;
    readonly dampingHz: number;
    readonly lowCutHz: number;
    readonly preDelaySeconds: number;
}

const LINE_SECONDS: readonly number[] = [0.0297, 0.0371, 0.0411, 0.0437, 0.0533, 0.0617, 0.0683, 0.0797];
const DIFFUSER_SECONDS: readonly number[] = [0.0047, 0.0083, 0.0127, 0.0036];
const DIFFUSER_GAIN = 0.6;
const RIGHT_DIFFUSER_STRETCH = 1.13;
const SIXTY_DECIBELS = 0.001;
const LOW_CUT_RESONANCE = 0.6;
const SILENCE = 0;
const FULL = 1;
const PAIR = 2;
const OUTPUT_GAIN = 0.5;
const TWO_PI = 2 * Math.PI;
const PASSES_FOR_LOOP = 2;

class Diffuser {
    private readonly line: Float32Array;
    private at = 0;

    public constructor(seconds: number) {
        this.line = new Float32Array(samplesIn(seconds));
    }

    public pass(input: number): number {
        const delayed = this.line[this.at], stored = input + DIFFUSER_GAIN * delayed;
        this.line[this.at] = stored;
        if (++this.at === this.line.length) this.at = 0;
        return delayed - DIFFUSER_GAIN * stored;
    }
}

export class Reverb {
    private readonly lines: Float32Array[];
    private readonly gains: number[];
    private readonly positions: number[];
    private readonly damped: number[];
    private readonly taps = new Float64Array(LINE_SECONDS.length);
    private readonly leftDiffusers = DIFFUSER_SECONDS.map(seconds => new Diffuser(seconds));
    private readonly rightDiffusers = DIFFUSER_SECONDS.map(seconds => new Diffuser(seconds * RIGHT_DIFFUSER_STRETCH));
    private readonly leftCut: StateVariableFilter;
    private readonly rightCut: StateVariableFilter;
    private readonly smoothing: number;
    private readonly preDelay: StereoBuffer;
    private preDelayAt = 0;
    public outLeft = SILENCE;
    public outRight = SILENCE;

    public constructor(room: RoomSettings) {
        const seconds = LINE_SECONDS.map(line => line * room.size);
        this.lines = seconds.map(line => new Float32Array(samplesIn(line)));
        this.gains = seconds.map(line => Math.pow(SIXTY_DECIBELS, line / room.decaySeconds));
        this.positions = seconds.map(() => 0);
        this.damped = seconds.map(() => SILENCE);
        this.smoothing = FULL - Math.exp(-TWO_PI * room.dampingHz / RENDER_RATE_HZ);
        this.leftCut = new StateVariableFilter(FilterMode.HighPass, room.lowCutHz, LOW_CUT_RESONANCE);
        this.rightCut = new StateVariableFilter(FilterMode.HighPass, room.lowCutHz, LOW_CUT_RESONANCE);
        this.preDelay = new StereoBuffer(Math.max(FULL, samplesIn(room.preDelaySeconds)));
    }

    public step(left: number, right: number): void {
        const at = this.preDelayAt, lines = this.lines, count = lines.length;
        let diffuseLeft = this.leftCut.filter(this.preDelay.left[at]), diffuseRight = this.rightCut.filter(this.preDelay.right[at]);
        this.preDelay.left[at] = left;
        this.preDelay.right[at] = right;
        this.preDelayAt = at + 1 === this.preDelay.length ? 0 : at + 1;
        for (const diffuser of this.leftDiffusers) diffuseLeft = diffuser.pass(diffuseLeft);
        for (const diffuser of this.rightDiffusers) diffuseRight = diffuser.pass(diffuseRight);
        let total = SILENCE;
        for (let i = 0; i < count; i++) {
            this.damped[i] += this.smoothing * (lines[i][this.positions[i]] - this.damped[i]);
            this.taps[i] = this.damped[i] * this.gains[i];
            total += this.taps[i];
        }
        this.outLeft = SILENCE;
        this.outRight = SILENCE;
        for (let i = 0; i < count; i++) {
            const goesLeft = i % PAIR === 0;
            lines[i][this.positions[i]] = (goesLeft ? diffuseLeft : diffuseRight) + this.taps[i] - PAIR * total / count;
            if (++this.positions[i] === lines[i].length) this.positions[i] = 0;
            const sign = i % (PAIR * PAIR) < PAIR ? FULL : -FULL;
            if (goesLeft) this.outLeft += sign * this.taps[i];
            else this.outRight += sign * this.taps[i];
        }
        this.outLeft *= OUTPUT_GAIN;
        this.outRight *= OUTPUT_GAIN;
    }
}

export function loopedReverb(send: StereoBuffer, room: RoomSettings): StereoBuffer {
    const reverb = new Reverb(room), wet = new StereoBuffer(send.length);
    for (let pass = 0; pass < PASSES_FOR_LOOP; pass++) {
        for (let i = 0; i < send.length; i++) {
            reverb.step(send.left[i], send.right[i]);
            wet.left[i] = reverb.outLeft;
            wet.right[i] = reverb.outRight;
        }
    }
    return wet;
}

export function reverbTail(dry: StereoBuffer, room: RoomSettings, wetGain: number, length: number): StereoBuffer {
    const reverb = new Reverb(room), mixed = new StereoBuffer(length);
    for (let i = 0; i < length; i++) {
        const left = i < dry.length ? dry.left[i] : SILENCE, right = i < dry.length ? dry.right[i] : SILENCE;
        reverb.step(left, right);
        mixed.left[i] = left + wetGain * reverb.outLeft;
        mixed.right[i] = right + wetGain * reverb.outRight;
    }
    return mixed;
}

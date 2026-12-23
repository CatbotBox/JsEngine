export const CENTRE_PAN = 0;

const QUARTER_TURN = Math.PI / 2;
const HALF = 0.5;
const UNIT = 1;
const SILENCE = 0;

export class StereoBuffer {
    public readonly left: Float32Array;
    public readonly right: Float32Array;

    public constructor(public readonly length: number) {
        this.left = new Float32Array(length);
        this.right = new Float32Array(length);
    }

    public static duplicating(mono: Float32Array): StereoBuffer {
        const buffer = new StereoBuffer(mono.length);
        buffer.left.set(mono);
        buffer.right.set(mono);
        return buffer;
    }

    public scale(gain: number): this {
        for (let i = 0; i < this.length; i++) {
            this.left[i] *= gain;
            this.right[i] *= gain;
        }
        return this;
    }

    public peak(): number {
        let peak = SILENCE;
        for (let i = 0; i < this.length; i++) peak = Math.max(peak, Math.abs(this.left[i]), Math.abs(this.right[i]));
        return peak;
    }

    public toMono(): Float32Array {
        const mono = new Float32Array(this.length);
        for (let i = 0; i < this.length; i++) mono[i] = HALF * (this.left[i] + this.right[i]);
        return mono;
    }
}

export interface PanGains {
    readonly left: number;
    readonly right: number;
}

export function panGains(pan: number): PanGains {
    const angle = (pan + UNIT) * HALF * QUARTER_TURN;
    return {left: Math.SQRT2 * Math.cos(angle), right: Math.SQRT2 * Math.sin(angle)};
}

export function mixWrapped(target: StereoBuffer, source: StereoBuffer, startSample: number, gain: number, pan: number): void {
    const gains = panGains(pan), length = target.length;
    let at = ((startSample % length) + length) % length;
    for (let i = 0; i < source.length; i++) {
        target.left[at] += gain * gains.left * source.left[i];
        target.right[at] += gain * gains.right * source.right[i];
        if (++at === length) at = 0;
    }
}

export function mixCut(target: StereoBuffer, source: StereoBuffer, startSample: number, gain: number, pan: number): void {
    const gains = panGains(pan), count = Math.min(source.length, target.length - startSample);
    for (let i = 0; i < count; i++) {
        target.left[startSample + i] += gain * gains.left * source.left[i];
        target.right[startSample + i] += gain * gains.right * source.right[i];
    }
}

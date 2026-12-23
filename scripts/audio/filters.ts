import {RENDER_RATE_HZ} from "./renderRate";

const HIGHEST_CUTOFF_FRACTION = 0.45;
const LOWEST_CUTOFF_HZ = 10;
const UNIT = 1;
const DOUBLE = 2;

export const FilterMode = {
    LowPass: "lowPass",
    BandPass: "bandPass",
    HighPass: "highPass",
} as const;

export type FilterMode = typeof FilterMode[keyof typeof FilterMode];

export const FLAT_RESONANCE = Math.SQRT1_2;

export class StateVariableFilter {
    private bandState = 0;
    private lowState = 0;
    private g = 0;
    private k = 0;
    private a1 = 0;

    public constructor(private readonly mode: FilterMode, cutoffHz: number, resonance: number) {
        this.tune(cutoffHz, resonance);
    }

    public tune(cutoffHz: number, resonance: number): void {
        const clampedHz = Math.min(HIGHEST_CUTOFF_FRACTION * RENDER_RATE_HZ, Math.max(LOWEST_CUTOFF_HZ, cutoffHz));
        this.g = Math.tan(Math.PI * clampedHz / RENDER_RATE_HZ);
        this.k = UNIT / resonance;
        this.a1 = UNIT / (UNIT + this.g * (this.g + this.k));
    }

    public filter(input: number): number {
        const high = input - this.lowState;
        const band = this.a1 * (this.bandState + this.g * high);
        const low = this.lowState + this.g * band;
        this.bandState = DOUBLE * band - this.bandState;
        this.lowState = DOUBLE * low - this.lowState;
        switch (this.mode) {
            case FilterMode.LowPass:
                return low;
            case FilterMode.BandPass:
                return this.k * band;
            case FilterMode.HighPass:
                return input - this.k * band - low;
        }
    }
}

export function filterInPlace(samples: Float32Array, mode: FilterMode, cutoffHz: number, resonance: number = FLAT_RESONANCE): Float32Array {
    const filter = new StateVariableFilter(mode, cutoffHz, resonance);
    for (let i = 0; i < samples.length; i++) samples[i] = filter.filter(samples[i]);
    return samples;
}

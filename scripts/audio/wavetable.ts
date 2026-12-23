export type HarmonicGain = (harmonic: number) => number;

const TABLE_SAMPLES = 4096;
const HIGHEST_AUDIBLE_HZ = 19000;
const LOWEST_NOTE_HZ = 24;
const LEVELS_PER_OCTAVE = 3;
const OCTAVE_RATIO = 2;
const TWO_PI = 2 * Math.PI;
const FUNDAMENTAL = 1;
const HALF = 0.5;
const SECOND_POINT = 1;
const THIRD_POINT = 2;
const HERMITE_WIDE = 1.5;
const HERMITE_NEAR = 2.5;
const HERMITE_DOUBLE = 2;
const SILENCE = 0;

export class Wavetable {
    private readonly tables = new Map<number, Float32Array>();

    public constructor(private readonly harmonicGain: HarmonicGain) {
    }

    public tableFor(hz: number): Float32Array {
        const level = Math.max(SILENCE, Math.ceil(LEVELS_PER_OCTAVE * Math.log2(hz / LOWEST_NOTE_HZ)));
        const known = this.tables.get(level);
        if (known !== undefined) return known;
        const highestHz = LOWEST_NOTE_HZ * Math.pow(OCTAVE_RATIO, level / LEVELS_PER_OCTAVE);
        const table = this.tableOf(Math.max(FUNDAMENTAL, Math.floor(HIGHEST_AUDIBLE_HZ / highestHz)));
        this.tables.set(level, table);
        return table;
    }

    private tableOf(harmonics: number): Float32Array {
        const table = new Float64Array(TABLE_SAMPLES);
        for (let harmonic = FUNDAMENTAL; harmonic <= harmonics; harmonic++) {
            const gain = this.harmonicGain(harmonic);
            if (gain === SILENCE) continue;
            for (let i = 0; i < TABLE_SAMPLES; i++) table[i] += gain * Math.sin(TWO_PI * ((harmonic * i) % TABLE_SAMPLES) / TABLE_SAMPLES);
        }
        return Float32Array.from(table);
    }
}

export function tableSample(table: Float32Array, phaseCycles: number): number {
    const position = phaseCycles * TABLE_SAMPLES, whole = Math.floor(position), t = position - whole, mask = TABLE_SAMPLES - 1;
    const before = table[(whole - 1) & mask], here = table[whole & mask], next = table[(whole + SECOND_POINT) & mask], after = table[(whole + THIRD_POINT) & mask];
    const slope = HALF * (next - before), curve = before - HERMITE_NEAR * here + HERMITE_DOUBLE * next - HALF * after;
    const bend = HALF * (after - before) + HERMITE_WIDE * (here - next);
    return ((bend * t + curve) * t + slope) * t + here;
}

const SAW_SCALE = 2 / Math.PI;
const SQUARE_SCALE = 4 / Math.PI;
const TRIANGLE_SCALE = 8 / (Math.PI * Math.PI);

function isOdd(harmonic: number): boolean {
    return harmonic % 2 === 1;
}

export function pulseWave(dutyCycle: number): Wavetable {
    return new Wavetable(harmonic => SQUARE_SCALE / harmonic * Math.sin(Math.PI * harmonic * dutyCycle));
}

export const SINE_WAVE = new Wavetable(harmonic => harmonic === FUNDAMENTAL ? 1 : SILENCE);
export const SAW_WAVE = new Wavetable(harmonic => SAW_SCALE / harmonic);
export const SQUARE_WAVE = new Wavetable(harmonic => isOdd(harmonic) ? SQUARE_SCALE / harmonic : SILENCE);
export const TRIANGLE_WAVE = new Wavetable(harmonic => isOdd(harmonic) ? TRIANGLE_SCALE / (harmonic * harmonic) * (harmonic % 4 === 1 ? 1 : -1) : SILENCE);

export function harmonicWave(gains: readonly number[]): Wavetable {
    return new Wavetable(harmonic => gains[harmonic - FUNDAMENTAL] ?? SILENCE);
}


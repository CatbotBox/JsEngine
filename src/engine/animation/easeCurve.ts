export interface EaseCurveKey {
    readonly time: number;
    readonly value: number;
    readonly inTangent: number;
    readonly outTangent: number;
}

export interface EaseCurveKeyProblem {
    readonly key: string;
    readonly expectation: string;
    readonly actual: unknown;
}

const KEYS_KEY = "keys";
const KEY_FIELDS: readonly (keyof EaseCurveKey)[] = ["time", "value", "inTangent", "outTangent"];
const FIRST_KEY = 0;
const HALVING_SHIFT = 1;
const ONE = 1;
const TWO = 2;
const THREE = 3;

function keyPath(index: number, field: keyof EaseCurveKey): string {
    return `${KEYS_KEY}[${index}].${field}`;
}

export function easeCurveKeysProblem(keys: readonly EaseCurveKey[]): EaseCurveKeyProblem | undefined {
    if (keys.length === 0) return {key: KEYS_KEY, expectation: "at least one key", actual: keys};
    for (let index = 0; index < keys.length; index++) {
        const key = keys[index];
        for (const field of KEY_FIELDS) {
            if (!Number.isFinite(key[field])) return {key: keyPath(index, field), expectation: "a finite number", actual: key[field]};
        }
        if (index > FIRST_KEY && key.time <= keys[index - 1].time) {
            return {key: keyPath(index, "time"), expectation: `a time greater than ${keyPath(index - 1, "time")} (${keys[index - 1].time})`, actual: key.time};
        }
    }
    return undefined;
}

function describeActual(actual: unknown): string {
    if (actual === undefined) return "nothing";
    return typeof actual === "number" ? String(actual) : JSON.stringify(actual);
}

function frozenKey(key: EaseCurveKey): EaseCurveKey {
    return Object.freeze({time: key.time, value: key.value, inTangent: key.inTangent, outTangent: key.outTangent});
}

export class EaseCurve {
    public readonly keys: readonly EaseCurveKey[];
    private readonly times: Float64Array;
    private readonly values: Float64Array;
    private readonly inTangents: Float64Array;
    private readonly outTangents: Float64Array;

    public constructor(keys: readonly EaseCurveKey[], public readonly sourcePath: string | undefined = undefined) {
        const problem = easeCurveKeysProblem(keys);
        if (problem !== undefined) throw new Error(`EaseCurve: ${problem.key} must be ${problem.expectation}, got ${describeActual(problem.actual)}`);
        this.keys = Object.freeze(keys.map(frozenKey));
        this.times = Float64Array.from(keys, key => key.time);
        this.values = Float64Array.from(keys, key => key.value);
        this.inTangents = Float64Array.from(keys, key => key.inTangent);
        this.outTangents = Float64Array.from(keys, key => key.outTangent);
    }

    public evaluate(t: number): number {
        const times = this.times, values = this.values, last = times.length - ONE;
        if (t <= times[FIRST_KEY]) return values[FIRST_KEY];
        if (t >= times[last]) return values[last];
        let low = FIRST_KEY, high = last;
        while (high - low > ONE) {
            const middle = (low + high) >> HALVING_SHIFT;
            if (times[middle] <= t) low = middle;
            else high = middle;
        }
        const dt = times[high] - times[low], s = (t - times[low]) / dt, s2 = s * s, s3 = s2 * s;
        const h00 = TWO * s3 - THREE * s2 + ONE, h10 = s3 - TWO * s2 + s, h01 = THREE * s2 - TWO * s3, h11 = s3 - s2;
        return h00 * values[low] + h10 * dt * this.outTangents[low] + h01 * values[high] + h11 * dt * this.inTangents[high];
    }
}

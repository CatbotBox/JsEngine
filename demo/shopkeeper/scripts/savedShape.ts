export type Shape<T> = (value: unknown) => value is T;

type ShapeOf<S> = S extends Shape<infer T> ? T : never;

const NOTHING = 0;

export function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isText(value: unknown): value is string {
    return typeof value === "string";
}

export function isFlag(value: unknown): value is boolean {
    return typeof value === "boolean";
}

export function isWhole(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value);
}

export function isAmount(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value) && value >= NOTHING;
}

export function isCount(value: unknown): value is number {
    return isWhole(value) && value >= NOTHING;
}

export function listOf<T>(shape: Shape<T>): Shape<T[]> {
    return (value): value is T[] => Array.isArray(value) && value.every(shape);
}

export function maybe<T>(shape: Shape<T>): Shape<T | undefined> {
    return (value): value is T | undefined => value === undefined || shape(value);
}

export function oneOf<T>(choices: readonly T[]): Shape<T> {
    return (value): value is T => choices.some(choice => choice === value);
}

export function recordOf<S extends Record<string, Shape<unknown>>>(shapes: S): Shape<{[K in keyof S]: ShapeOf<S[K]>}> {
    return (value): value is {[K in keyof S]: ShapeOf<S[K]>} => isRecord(value) && Object.entries(shapes).every(([key, shape]) => shape(value[key]));
}

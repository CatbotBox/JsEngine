export interface SavedShape<T> {
    read(data: unknown, place: string): T;

    write(value: T): unknown;
}

export type SavedIn<Shape> = Shape extends SavedShape<infer T> ? T : never;

type SavedFields = Readonly<Record<string, SavedShape<unknown>>>;

const NOTHING = 0;

function fitting<T>(data: unknown, fits: boolean, place: string, description: string): T {
    if (!fits) throw new Error(`${place} is not ${description}`);
    return data as T;
}

function unchanged<T>(value: T): T {
    return value;
}

function recordIn(data: unknown, place: string): Readonly<Record<string, unknown>> {
    return fitting(data, typeof data === "object" && data !== null && !Array.isArray(data), place, "a record");
}

export const SAVED_TEXT: SavedShape<string> = {read: (data, place) => fitting(data, typeof data === "string", place, "a text"), write: unchanged};
export const SAVED_FLAG: SavedShape<boolean> = {read: (data, place) => fitting(data, typeof data === "boolean", place, "true or false"), write: unchanged};
export const SAVED_NUMBER: SavedShape<number> = {read: (data, place) => fitting(data, Number.isFinite(data), place, "a number"), write: unchanged};
export const SAVED_AMOUNT: SavedShape<number> = {read: (data, place) => fitting(data, typeof data === "number" && data >= NOTHING, place, "a number from 0 up"), write: unchanged};
export const SAVED_COUNT: SavedShape<number> = {read: (data, place) => fitting(data, Number.isInteger(data) && Number(data) >= NOTHING, place, "a whole number from 0 up"), write: unchanged};

export function savedGuard<T>(description: string, fits: (data: unknown) => data is T): SavedShape<T> {
    return {read: (data, place) => fitting(data, fits(data), place, description), write: unchanged};
}

export function savedChoice<T>(choices: readonly T[]): SavedShape<T> {
    return savedGuard(`one of ${choices.join(", ")}`, (data): data is T => choices.some(choice => choice === data));
}

export function savedAs<Stored, T>(stored: SavedShape<Stored>, read: (stored: Stored) => T, write: (value: T) => Stored): SavedShape<T> {
    return {read: (data, place) => read(stored.read(data, place)), write: value => stored.write(write(value))};
}

export function savedList<T>(shape: SavedShape<T>): SavedShape<T[]> {
    return {read: (data, place) => fitting<unknown[]>(data, Array.isArray(data), place, "a list").map((item, index) => shape.read(item, `${place}[${index}]`)), write: list => list.map(item => shape.write(item))};
}

export function savedSet<T>(shape: SavedShape<T>): SavedShape<Set<T>> {
    return savedAs(savedList(shape), list => new Set(list), set => [...set]);
}

export function savedMap<T>(shape: SavedShape<T>): SavedShape<Map<string, T>> {
    return {
        read: (data, place) => new Map(Object.entries(recordIn(data, place)).map(([name, value]) => [name, shape.read(value, `${place}.${name}`)])),
        write: map => Object.fromEntries([...map].map(([name, value]) => [name, shape.write(value)])),
    };
}

export function savedRecord<Fields extends SavedFields>(fields: Fields): SavedShape<{[Name in keyof Fields]: SavedIn<Fields[Name]>}> {
    const shapes = Object.entries(fields);
    return {
        read(data, place) {
            const record = recordIn(data, place);
            return Object.fromEntries(shapes.map(([name, shape]) => [name, shape.read(record[name], `${place}.${name}`)])) as {[Name in keyof Fields]: SavedIn<Fields[Name]>};
        },
        write: value => Object.fromEntries(shapes.map(([name, shape]) => [name, shape.write(value[name])])),
    };
}

export function savedOptional<T>(shape: SavedShape<T>): SavedShape<T | undefined> {
    return {read: (data, place) => data === undefined ? undefined : shape.read(data, place), write: value => value === undefined ? undefined : shape.write(value)};
}

export function savedOr<T>(shape: SavedShape<T>, whenMissing: () => NoInfer<T>): SavedShape<T> {
    return {read: (data, place) => data === undefined ? whenMissing() : shape.read(data, place), write: value => shape.write(value)};
}

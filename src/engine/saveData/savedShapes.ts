export interface SavedShape<T> {
    read(data: unknown, place: string): T;

    write(value: T): unknown;
}

export type SavedIn<Shape> = Shape extends SavedShape<infer T> ? T : never;

type SavedFields = Readonly<Record<string, SavedShape<unknown>>>;

const NOTHING = 0;

export function savedGuard<T>(description: string, fits: (data: unknown) => data is T): SavedShape<T> {
    return {
        read(data, place) {
            if (!fits(data)) throw new Error(`${place} is not ${description}`);
            return data;
        },
        write: value => value,
    };
}

const RECORD = savedGuard("a record", (data): data is Readonly<Record<string, unknown>> => typeof data === "object" && data !== null && !Array.isArray(data));
const LIST = savedGuard("a list", (data): data is readonly unknown[] => Array.isArray(data));

export const SAVED_TEXT = savedGuard("a text", (data): data is string => typeof data === "string");
export const SAVED_FLAG = savedGuard("true or false", (data): data is boolean => typeof data === "boolean");
export const SAVED_AMOUNT = savedGuard("a number from 0 up", (data): data is number => typeof data === "number" && data >= NOTHING);
export const SAVED_COUNT = savedGuard("a whole number from 0 up", (data): data is number => Number.isInteger(data) && Number(data) >= NOTHING);

export function savedChoice<T>(choices: readonly T[]): SavedShape<T> {
    return savedGuard(`one of ${choices.join(", ")}`, (data): data is T => choices.some(choice => choice === data));
}

export function savedAs<Stored, T>(stored: SavedShape<Stored>, read: (stored: Stored) => T, write: (value: T) => Stored): SavedShape<T> {
    return {read: (data, place) => read(stored.read(data, place)), write: value => stored.write(write(value))};
}

export function savedList<T>(shape: SavedShape<T>): SavedShape<T[]> {
    return {read: (data, place) => LIST.read(data, place).map((item, index) => shape.read(item, `${place}[${index}]`)), write: list => list.map(item => shape.write(item))};
}

export function savedSet<T>(shape: SavedShape<T>): SavedShape<Set<T>> {
    return savedAs(savedList(shape), list => new Set(list), set => [...set]);
}

export function savedMap<T>(shape: SavedShape<T>): SavedShape<Map<string, T>> {
    return {
        read: (data, place) => new Map(Object.entries(RECORD.read(data, place)).map(([name, value]) => [name, shape.read(value, `${place}.${name}`)])),
        write: map => Object.fromEntries([...map].map(([name, value]) => [name, shape.write(value)])),
    };
}

export function savedRecord<Fields extends SavedFields>(fields: Fields): SavedShape<{[Name in keyof Fields]: SavedIn<Fields[Name]>}> {
    const shapes = Object.entries(fields);
    return {
        read(data, place) {
            const record = RECORD.read(data, place);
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

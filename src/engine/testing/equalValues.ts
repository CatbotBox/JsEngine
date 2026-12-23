export type ValueComparison = (a: unknown, b: unknown) => boolean;

const OBJECT_TAG = "[object Object]";

type Keyed = Readonly<Record<PropertyKey, unknown>>;

function isKeyed(value: unknown): value is Keyed {
    return Object.prototype.toString.call(value) === OBJECT_TAG;
}

function enumerableKeysOf(value: Keyed): PropertyKey[] {
    return Reflect.ownKeys(value).filter(key => Object.prototype.propertyIsEnumerable.call(value, key));
}

export function equalIgnoringUndefinedKeys(isSameLeaf: ValueComparison): ValueComparison {
    const compared = new Map<unknown, unknown>();

    const haveSameKeys = (a: Keyed, b: Keyed): boolean => [...new Set([...enumerableKeysOf(a), ...enumerableKeysOf(b)])].every(key => areEqual(a[key], b[key]));

    const areEqual = (a: unknown, b: unknown): boolean => {
        if (Object.is(a, b)) return true;
        const isArrayPair = Array.isArray(a) && Array.isArray(b), isMapPair = a instanceof Map && b instanceof Map, isSetPair = a instanceof Set && b instanceof Set;
        if (!isArrayPair && !isMapPair && !isSetPair && !(isKeyed(a) && isKeyed(b))) return isSameLeaf(a, b);
        if (compared.get(a) === b) return true;
        compared.set(a, b);
        if (isArrayPair) return a.length === b.length && Array.from(a).every((value, index) => areEqual(value, b[index]));
        if (isMapPair) return a.size === b.size && [...a].every(([key, value]) => b.has(key) && areEqual(value, b.get(key)));
        if (isSetPair) return a.size === b.size && [...a].every(value => b.has(value) || [...b].some(other => areEqual(value, other)));
        return haveSameKeys(a as Keyed, b as Keyed);
    };
    return areEqual;
}

export type ConfigOverride = readonly [path: string, value: number];

const PATH_SEPARATOR = ".";
const OVERRIDE_SEPARATOR = ";";
const VALUE_SEPARATOR = "=";
const INDEX_PATTERN = /^\d+$/;

export function parseOverrides(text: string): ConfigOverride[] {
    if (text.trim() === "") return [];
    return text.split(OVERRIDE_SEPARATOR).map(part => {
        const [path, value] = part.split(VALUE_SEPARATOR);
        const parsed = Number(value);
        if (path === undefined || value === undefined || !Number.isFinite(parsed)) throw new Error(`--set expects path=number pairs separated by "${OVERRIDE_SEPARATOR}", got "${part}"`);
        return [path.trim(), parsed] as const;
    });
}

function childOf(parent: unknown, segment: string, path: string): unknown {
    if (Array.isArray(parent)) {
        if (INDEX_PATTERN.test(segment)) return parent[Number(segment)];
        const named = parent.find(item => typeof item === "object" && item !== null && String((item as {name?: unknown}).name).toUpperCase() === segment.toUpperCase());
        if (named === undefined) throw new Error(`--set ${path}: no list entry named "${segment}"`);
        return named;
    }
    if (typeof parent !== "object" || parent === null || !(segment in parent)) throw new Error(`--set ${path}: no field "${segment}"`);
    return (parent as Record<string, unknown>)[segment];
}

export function applyOverrides(config: object, overrides: readonly ConfigOverride[]): void {
    for (const [path, value] of overrides) {
        const segments = path.split(PATH_SEPARATOR), last = segments.pop()!;
        let target: unknown = config;
        for (const segment of segments) target = childOf(target, segment, path);
        if (typeof target !== "object" || target === null || typeof (target as Record<string, unknown>)[last] !== "number") throw new Error(`--set ${path}: not a number field`);
        (target as Record<string, unknown>)[last] = value;
    }
}

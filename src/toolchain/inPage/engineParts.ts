import {prebuiltEngineExport} from "./prebuiltEngineExports";

export type EngineNames = ReadonlySet<string> | "every";
export type UsedEngineNames = ReadonlyMap<string, EngineNames>;

export interface EnginePart {
    readonly code: string;
    readonly needs: readonly number[];
}

export interface EngineExport {
    readonly part: number;
    readonly variable: string;
}

export interface EngineParts {
    readonly parts: readonly EnginePart[];
    readonly alwaysRun: readonly number[];
    readonly exportsByEntryPoint: Readonly<Record<string, Readonly<Record<string, EngineExport>>>>;
}

const LINE_BREAK = "\n";

function usedExports({exportsByEntryPoint}: EngineParts, entryPoint: string, names: EngineNames): readonly (readonly [string, EngineExport])[] {
    const offered = Object.entries(exportsByEntryPoint[entryPoint]);
    return names === "every" ? offered : offered.filter(([name]) => names.has(name));
}

function neededParts({parts}: EngineParts, wanted: readonly number[]): readonly number[] {
    const needed = new Set<number>(), waiting = [...wanted];
    for (let part = waiting.pop(); part !== undefined; part = waiting.pop()) {
        if (needed.has(part)) continue;
        needed.add(part);
        waiting.push(...parts[part].needs);
    }
    return [...needed].sort((a, b) => a - b);
}

export function engineCodeWith(engine: EngineParts, used: UsedEngineNames): string {
    const exported = [...used].map(([entryPoint, names]) => ({name: prebuiltEngineExport(entryPoint), exports: usedExports(engine, entryPoint, names)}));
    const needed = neededParts(engine, [...engine.alwaysRun, ...exported.flatMap(({exports}) => exports.map(([, {part}]) => part))]);
    const namespaces = exported.map(({name, exports}) => `${name}: {${exports.map(([exportName, {variable}]) => `get ${exportName}() { return ${variable}; }`).join(", ")}}`);
    return [
        `const {${exported.map(({name}) => name).join(", ")}} = (() => {`,
        ...needed.map(part => engine.parts[part].code),
        `return {${namespaces.join(", ")}};`,
        "})();",
    ].join(LINE_BREAK);
}

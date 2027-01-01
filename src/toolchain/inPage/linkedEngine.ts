import {engineCodeWith} from "./engineParts";
import type {EngineParts, UsedEngineNames} from "./engineParts";
import {prebuiltEngineExport} from "./prebuiltEngineExports";

export interface LinkedEngine {
    readonly entryPoints: ReadonlySet<string>;

    codeWith(used: UsedEngineNames): string;
}

export function engineAt(url: string, entryPoints: readonly string[]): LinkedEngine {
    return {entryPoints: new Set(entryPoints), codeWith: used => `import {${[...used.keys()].map(prebuiltEngineExport).join(", ")}} from ${JSON.stringify(url)};`};
}

export function engineInParts(engine: EngineParts): LinkedEngine {
    return {entryPoints: new Set(Object.keys(engine.exportsByEntryPoint)), codeWith: used => engineCodeWith(engine, used)};
}

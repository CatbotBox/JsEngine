import type {BunPlugin} from "bun";
import {ENGINE_IMPORT_PREFIX} from "../projectLayout";
import {closestPublicEntryPoints, isPublicEntryPoint} from "../publicEntryPoints";

const ENGINE_IMPORT_FILTER = new RegExp(`^${ENGINE_IMPORT_PREFIX.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}`);

export function engineImportError(specifier: string): string | undefined {
    const entryPoint = specifier.slice(ENGINE_IMPORT_PREFIX.length);
    if (isPublicEntryPoint(entryPoint)) return undefined;
    const closest = closestPublicEntryPoints(entryPoint).map(each => ENGINE_IMPORT_PREFIX + each).join(", ");
    return `${specifier} is not an engine entry point; import from the closest entry point instead: ${closest}`;
}

export const ENGINE_IMPORT_CHECK: BunPlugin = {
    name: "jsengine-import-check",
    setup(build) {
        build.onResolve({filter: ENGINE_IMPORT_FILTER}, args => {
            const error = engineImportError(args.path);
            if (error !== undefined) throw new Error(error);
            return undefined;
        });
    },
};

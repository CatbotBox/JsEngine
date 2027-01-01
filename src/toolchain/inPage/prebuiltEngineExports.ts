const SEPARATORS = /\//g;
const SEPARATOR_IN_NAME = "$";
const NAME_PREFIX = "$";

export function prebuiltEngineExport(entryPoint: string): string {
    return NAME_PREFIX + entryPoint.replace(SEPARATORS, SEPARATOR_IN_NAME);
}

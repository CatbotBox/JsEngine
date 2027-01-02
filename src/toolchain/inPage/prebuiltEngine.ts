import {ENGINE_IMPORT_PREFIX} from "../projectLayout";
import {REPO_ROOT} from "../repoPaths";
import {editorWorkerDefines} from "../targets";
import {bundleLogLines} from "../build/bundleLogs";
import {CliError} from "../cliArguments";
import {browserEntryPoints} from "./browserEntryPoints";
import {prebuiltEngineExport} from "./prebuiltEngineExports";

const ENTRY = "jsengine-prebuilt-engine";
const ENTRY_NAMESPACE = "jsengine-prebuilt-engine";
const WEB_TARGET = "web";
const LINE_BREAK = "\n";

function entrySource(): string {
    return browserEntryPoints().map(entryPoint => `export * as ${prebuiltEngineExport(entryPoint)} from ${JSON.stringify(ENGINE_IMPORT_PREFIX + entryPoint)};`).join(LINE_BREAK);
}

export async function prebuiltEngineCode(): Promise<string> {
    const result = await Bun.build({
        entrypoints: [ENTRY],
        target: "browser",
        format: "esm",
        minify: {whitespace: true, syntax: true, identifiers: false},
        define: editorWorkerDefines(WEB_TARGET),
        throw: false,
        plugins: [{
            name: "jsengine-prebuilt-engine",
            setup(build) {
                build.onResolve({filter: new RegExp(`^${ENTRY}$`)}, () => ({path: ENTRY, namespace: ENTRY_NAMESPACE}));
                build.onLoad({filter: /.*/, namespace: ENTRY_NAMESPACE}, () => ({contents: entrySource(), loader: "ts", resolveDir: REPO_ROOT}));
            },
        }],
    });
    if (!result.success) throw new CliError("prebuilding the engine failed:", bundleLogLines(result.logs));
    return await result.outputs[0].text();
}

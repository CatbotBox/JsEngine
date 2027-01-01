import {join} from "path";
import {DEV_RELOAD_DEFINE} from "../../hosts/web/devReload";
import {CliError} from "../cliArguments";
import {ENGINE_IMPORT_PREFIX} from "../projectLayout";
import {REPO_ROOT} from "../repoPaths";
import {featureDefines} from "../targets";
import {ASSET_LISTING_ENTRY_POINT} from "./assetListingEntry";
import {browserEntryPoints} from "./browserEntryPoints";
import type {EngineParts} from "./engineParts";
import {enginePartsIn} from "./enginePartsReading";
import {prebuiltEngineExport} from "./prebuiltEngineExports";

const ENTRY = "jsengine-website-engine";
const ENTRY_NAMESPACE = "jsengine-website-engine";
const WEB_TARGET = "web";
const EDITOR_PACKAGE = /^editor(\/|$)/;
const ASSET_LISTING_MODULE = join(__dirname, "assetListing.ts");
const LINE_BREAK = "\n";

export async function websiteEngineParts(): Promise<EngineParts> {
    const sources = new Map(browserEntryPoints().filter(entryPoint => !EDITOR_PACKAGE.test(entryPoint)).map(entryPoint => [entryPoint, ENGINE_IMPORT_PREFIX + entryPoint]));
    sources.set(ASSET_LISTING_ENTRY_POINT, ASSET_LISTING_MODULE);
    const contents = [...sources].map(([entryPoint, source]) => `export * as ${prebuiltEngineExport(entryPoint)} from ${JSON.stringify(source)};`).join(LINE_BREAK);
    const result = await Bun.build({
        entrypoints: [ENTRY],
        target: "browser",
        format: "esm",
        minify: true,
        define: {[DEV_RELOAD_DEFINE]: JSON.stringify(false), ...featureDefines(WEB_TARGET)},
        throw: false,
        plugins: [{
            name: ENTRY,
            setup(build) {
                build.onResolve({filter: new RegExp(`^${ENTRY}$`)}, () => ({path: ENTRY, namespace: ENTRY_NAMESPACE}));
                build.onLoad({filter: /.*/, namespace: ENTRY_NAMESPACE}, () => ({contents, loader: "ts", resolveDir: REPO_ROOT}));
            },
        }],
    });
    if (!result.success) throw new CliError("prebuilding the engine for exported websites failed:", result.logs.map(String));
    return enginePartsIn(await result.outputs[0].text(), new Map([...sources.keys()].map(entryPoint => [prebuiltEngineExport(entryPoint), entryPoint])));
}

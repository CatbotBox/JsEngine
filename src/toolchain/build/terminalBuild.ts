import {join, resolve} from "path";
import {CliError} from "../cliArguments";
import {writeGeneratedFiles} from "../generate/generatedFiles";
import {reportGeneratedFiles} from "../generate/generatedFilesReport";
import {displayPath} from "../project";
import {TERMINAL_MAIN_FILE} from "../projectLayout";
import {featureDefines} from "../targets";
import type {RunTarget} from "../targets";
import {bundleLogLines} from "./bundleLogs";
import {bundleInputsOf, bundleProjectCode, requireMetafile} from "./bundleMetafile";
import type {MetafileBuildConfig} from "./bundleMetafile";
import {ENGINE_IMPORT_CHECK} from "./engineImportCheck";
import {checkBundleFeatures} from "./featureDetection";
import {targetFeatureReport} from "./featureReport";
import type {TargetFeatureReport} from "./featureReport";
import {TERMINAL_BUNDLE_BANNER, TERMINAL_BUNDLE_DEFINES} from "./terminalBundleFolder";

const TERMINAL_TARGET: RunTarget = "terminal";

export async function checkTerminalBuild(projectFolder: string): Promise<TargetFeatureReport> {
    const folder = resolve(projectFolder);
    reportGeneratedFiles(writeGeneratedFiles(folder), "regenerate");
    const entry = join(folder, TERMINAL_MAIN_FILE);
    const bundle = `${displayPath(folder)} ${TERMINAL_TARGET}`;
    const config: MetafileBuildConfig = {
        entrypoints: [entry],
        target: "bun",
        minify: true,
        metafile: true,
        throw: false,
        banner: TERMINAL_BUNDLE_BANNER,
        define: {...TERMINAL_BUNDLE_DEFINES, ...featureDefines(TERMINAL_TARGET)},
        plugins: [ENGINE_IMPORT_CHECK],
    };
    const result = await bundleProjectCode(folder, config);
    if (!result.success) throw new CliError(`bundling ${displayPath(entry)} for the ${TERMINAL_TARGET} failed:`, bundleLogLines(result.logs));
    const inputs = bundleInputsOf(entry, requireMetafile(result, bundle));
    return targetFeatureReport(TERMINAL_TARGET, checkBundleFeatures([{...inputs, name: bundle, target: TERMINAL_TARGET}]));
}

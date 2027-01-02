import {existsSync, mkdirSync, rmSync} from "fs";
import {join} from "path";
import type {GameServerFiles} from "../../editor/desktop";
import {CliError} from "../cliArguments";
import {lastingWorldOf} from "../../engine/project/projectTargets";
import {displayPath, readProjectManifest} from "../project";
import {HOSTED_SERVER_MAIN_FILE, projectSlug} from "../projectLayout";
import {builtProjectSite, siteProjectFolders} from "../projectSites";
import {featureDefines, HOSTED_SERVER_TARGET, LASTING_WORLD_TARGET} from "../targets";
import {bundleLogLines} from "./bundleLogs";
import {bundleInputsOf, bundleProjectCode, requireMetafile} from "./bundleMetafile";
import {ENGINE_IMPORT_CHECK} from "./engineImportCheck";
import {checkBundleFeatures} from "./featureDetection";
import {requireTargetFeatures, targetFeatureReport} from "./featureReport";
import {gameServerScriptFile, gameServerScriptIn, WINDOW_GAME_SERVERS} from "./gameServerScripts";
import type {GameServerPlace} from "./gameServerScripts";

const READABLE_STACKS_MINIFY = {whitespace: true, syntax: true, identifiers: false} as const;

function hostedServerMainOf(projectFolder: string): string | undefined {
    const main = join(projectFolder, HOSTED_SERVER_MAIN_FILE);
    return existsSync(main) ? main : undefined;
}

async function buildGameServer(projectFolder: string, main: string, scriptsFolder: string): Promise<void> {
    const serverTarget = lastingWorldOf(readProjectManifest(projectFolder).targets) === undefined ? HOSTED_SERVER_TARGET : LASTING_WORLD_TARGET;
    const bundle = `${displayPath(projectFolder)} ${serverTarget}`;
    mkdirSync(scriptsFolder, {recursive: true});
    const result = await bundleProjectCode(projectFolder, {
        entrypoints: [main],
        outdir: scriptsFolder,
        naming: gameServerScriptFile(projectSlug(projectFolder)),
        target: "node",
        format: "cjs",
        minify: READABLE_STACKS_MINIFY,
        metafile: true,
        throw: false,
        define: featureDefines(serverTarget),
        plugins: [ENGINE_IMPORT_CHECK],
    });
    if (!result.success) throw new CliError(`bundling the ${bundle} failed:`, bundleLogLines(result.logs));
    const inputs = bundleInputsOf(main, requireMetafile(result, bundle));
    requireTargetFeatures(targetFeatureReport(serverTarget, checkBundleFeatures([{...inputs, name: bundle, target: serverTarget}])));
}

export async function buildGameServers(project: string | undefined, place: GameServerPlace = WINDOW_GAME_SERVERS): Promise<void> {
    for (const folder of siteProjectFolders(project)) {
        const main = hostedServerMainOf(folder);
        if (main === undefined) rmSync(gameServerScriptIn(place, projectSlug(folder)), {force: true});
        else await buildGameServer(folder, main, place.scriptsFolder);
    }
}

export function builtGameServerOf(projectFolder: string, place: GameServerPlace = WINDOW_GAME_SERVERS): GameServerFiles | undefined {
    if (hostedServerMainOf(projectFolder) === undefined) return undefined;
    const script = gameServerScriptIn(place, projectSlug(projectFolder));
    if (!existsSync(script)) throw new CliError(`${displayPath(script)} does not exist; build the project first (drop --no-build)`);
    return {script, dataDirectory: builtProjectSite(place.siteFolder, projectFolder)};
}

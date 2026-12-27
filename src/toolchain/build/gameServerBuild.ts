import {existsSync, mkdirSync} from "fs";
import {join} from "path";
import type {GameServerFiles} from "../../editor/desktop";
import {CliError} from "../cliArguments";
import {displayPath} from "../project";
import {HOSTED_SERVER_MAIN_FILE, projectSlug} from "../projectLayout";
import {builtProjectSite, siteProjectFolders} from "../projectSites";
import {WEB_DIST, WINDOW_DIST} from "../repoPaths";
import {featureDefines, HOSTED_SERVER_TARGET} from "../targets";
import {bundleInputsOf, bundleProjectCode, requireMetafile} from "./bundleMetafile";
import {ENGINE_IMPORT_CHECK} from "./engineImportCheck";
import {checkBundleFeatures} from "./featureDetection";
import {requireTargetFeatures, targetFeatureReport} from "./featureReport";

const GAME_SERVERS_FOLDER = join(WINDOW_DIST, "game-servers");
const SCRIPT_EXTENSION = ".js";
const READABLE_STACKS_MINIFY = {whitespace: true, syntax: true, identifiers: false} as const;

function hostedServerMainOf(projectFolder: string): string | undefined {
    const main = join(projectFolder, HOSTED_SERVER_MAIN_FILE);
    return existsSync(main) ? main : undefined;
}

function gameServerScriptOf(projectFolder: string): string {
    return join(GAME_SERVERS_FOLDER, projectSlug(projectFolder) + SCRIPT_EXTENSION);
}

async function buildGameServer(projectFolder: string, main: string): Promise<void> {
    const bundle = `${displayPath(projectFolder)} ${HOSTED_SERVER_TARGET}`;
    mkdirSync(GAME_SERVERS_FOLDER, {recursive: true});
    const result = await bundleProjectCode(projectFolder, {
        entrypoints: [main],
        outdir: GAME_SERVERS_FOLDER,
        naming: projectSlug(projectFolder) + SCRIPT_EXTENSION,
        target: "node",
        format: "cjs",
        minify: READABLE_STACKS_MINIFY,
        metafile: true,
        throw: false,
        define: featureDefines(HOSTED_SERVER_TARGET),
        plugins: [ENGINE_IMPORT_CHECK],
    });
    if (!result.success) throw new CliError(`bundling the ${bundle} failed:`, result.logs.map(String));
    const inputs = bundleInputsOf(main, requireMetafile(result, bundle));
    requireTargetFeatures(targetFeatureReport(HOSTED_SERVER_TARGET, checkBundleFeatures([{...inputs, name: bundle, target: HOSTED_SERVER_TARGET}])));
}

export async function buildGameServers(project: string | undefined): Promise<void> {
    for (const folder of siteProjectFolders(project)) {
        const main = hostedServerMainOf(folder);
        if (main !== undefined) await buildGameServer(folder, main);
    }
}

export function builtGameServerOf(projectFolder: string): GameServerFiles | undefined {
    if (hostedServerMainOf(projectFolder) === undefined) return undefined;
    const script = gameServerScriptOf(projectFolder);
    if (!existsSync(script)) throw new CliError(`${displayPath(script)} does not exist; build the project first (drop --no-build)`);
    return {script, dataDirectory: builtProjectSite(WEB_DIST, projectFolder)};
}

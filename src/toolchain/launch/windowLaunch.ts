import {gameServerFlags, sharingFlags} from "../../editor/desktop";
import type {EditorSharing, GameServerFiles} from "../../editor/desktop";
import {FINGERPRINT_PARAMETER, NESTED_PROJECT_PARAMETER} from "../../editor/project/projectServerApi";
import {buildGameServers, builtGameServerOf} from "../build/gameServerBuild";
import {buildWebSite} from "../build/webBuild";
import type {BuildListing} from "../build/webBuild";
import {usageError} from "../cliArguments";
import type {OptionSpec, ParsedOptions} from "../cliArguments";
import {bundleMainProcess, electronEnvironment} from "../build/windowBuild";
import {requireTargetFeatures} from "../build/featureReport";
import type {TargetFeatureReport} from "../build/featureReport";
import {builtProjectSite} from "../projectSites";
import {REPO_ROOT, WEB_DIST} from "../repoPaths";
import type {HostTarget} from "../targets";

export interface WindowLaunchOptions {
    readonly page: string;
    readonly build: boolean;
    readonly smoke: boolean;
    readonly screenshot?: string;
    readonly project?: string;
    readonly smokeSteps?: string;
    readonly smokeTitle?: string;
    readonly devicePixelRatio?: string;
    readonly sharing?: EditorSharing;
    readonly nestedProjectOrNone?: string;
    readonly remotePage?: string;
    readonly fingerprint?: string;
    readonly hostingProjectOrNone?: string;
}

export interface WindowSiteBuild {
    readonly mainProcess: string;
    readonly features: TargetFeatureReport;
}

const SMOKE_FLAG = "--smoke";
const REMOTE_PAGE_FLAG = "--remote-page";
const DEVICE_PIXEL_RATIO = "device-pixel-ratio";

export const DEVICE_PIXEL_RATIO_OPTION: OptionSpec = {kind: "value"};

export function devicePixelRatioOf(options: ParsedOptions): string | undefined {
    const text = options.value(DEVICE_PIXEL_RATIO);
    if (text === undefined) return undefined;
    if (!(Number(text) > 0)) throw usageError(`--${DEVICE_PIXEL_RATIO} must be a number above 0; got "${text}"`);
    return text;
}
const WINDOW_TARGET: HostTarget = "window";

export async function buildWindowSite(project?: string, listing: BuildListing = "summary"): Promise<WindowSiteBuild> {
    const features = await buildWebSite({prod: false, target: WINDOW_TARGET, project, regenerate: true, listing});
    return {mainProcess: await bundleMainProcess(), features};
}

async function checkedWindowSite(project: string | undefined): Promise<string> {
    const built = await buildWindowSite(project);
    requireTargetFeatures(built.features);
    return built.mainProcess;
}

async function gameServerFor({hostingProjectOrNone, build}: WindowLaunchOptions): Promise<GameServerFiles | undefined> {
    if (hostingProjectOrNone === undefined) return undefined;
    if (build) await buildGameServers(hostingProjectOrNone);
    return builtGameServerOf(hostingProjectOrNone);
}

export async function launchWindow(options: WindowLaunchOptions): Promise<number> {
    const buildsSite = options.build && options.remotePage === undefined;
    const mainProcess = buildsSite ? await checkedWindowSite(options.project) : await bundleMainProcess();
    if (options.project !== undefined) builtProjectSite(WEB_DIST, options.project);
    const gameServer = await gameServerFor(options);
    const electron = require("electron") as string;
    const forwardedFlags = [
        ...(options.smoke ? [SMOKE_FLAG] : []),
        ...(options.screenshot === undefined ? [] : [`--screenshot=${options.screenshot}`]),
        ...(options.smokeSteps === undefined ? [] : [`--smoke-steps=${options.smokeSteps}`]),
        ...(options.smokeTitle === undefined ? [] : [`--smoke-title=${options.smokeTitle}`]),
        ...(options.devicePixelRatio === undefined ? [] : [`--device-pixel-ratio=${options.devicePixelRatio}`]),
        ...(options.sharing === undefined ? [] : sharingFlags(options.sharing)),
        ...(options.nestedProjectOrNone === undefined ? [] : [`--${NESTED_PROJECT_PARAMETER}=${options.nestedProjectOrNone}`]),
        ...(options.remotePage === undefined ? [] : [`${REMOTE_PAGE_FLAG}=${options.remotePage}`]),
        ...(gameServer === undefined ? [] : gameServerFlags(gameServer)),
        ...(options.fingerprint === undefined ? [] : [`--${FINGERPRINT_PARAMETER}=${options.fingerprint}`]),
    ];
    const child = Bun.spawn([electron, mainProcess, `--dist=${WEB_DIST}`, `--page=${options.page}`, `--repo=${REPO_ROOT}`, `--bun=${process.execPath}`, ...forwardedFlags], {
        stdio: ["inherit", "inherit", "inherit"],
        env: electronEnvironment(),
    });
    return await child.exited;
}

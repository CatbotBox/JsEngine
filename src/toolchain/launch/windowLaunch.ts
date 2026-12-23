import {SHARE_BUILDS_FLAG, SHARE_HOST_FLAG, SHARE_PAGE_FLAG, SHARE_PORT_FLAG, SHARE_PROJECT_FLAG, SHARE_TLS_CERT_FLAG, SHARE_TLS_KEY_FLAG, SharedBuilds} from "../../editor/desktop";
import type {ProjectSharingSettings} from "../../editor/desktop";
import {FINGERPRINT_PARAMETER} from "../../editor/project/projectServerApi";
import {buildWebSite} from "../build/webBuild";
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
    readonly sharing?: ProjectSharingSettings;
    readonly remotePage?: string;
    readonly fingerprint?: string;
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

export async function buildWindowSite(project?: string): Promise<WindowSiteBuild> {
    const features = await buildWebSite({prod: false, target: WINDOW_TARGET, project, regenerate: true});
    return {mainProcess: await bundleMainProcess(), features};
}

async function checkedWindowSite(project: string | undefined): Promise<string> {
    const built = await buildWindowSite(project);
    requireTargetFeatures(built.features);
    return built.mainProcess;
}

function sharingFlags(sharing: ProjectSharingSettings | undefined): string[] {
    if (sharing === undefined) return [];
    return [
        `--${SHARE_HOST_FLAG}=${sharing.host}`,
        `--${SHARE_PORT_FLAG}=${sharing.port}`,
        `--${SHARE_PROJECT_FLAG}=${sharing.projectFolder}`,
        ...(sharing.pagePathOrNone === undefined ? [] : [`--${SHARE_PAGE_FLAG}=${sharing.pagePathOrNone}`]),
        ...(sharing.builds === SharedBuilds.Allowed ? [`--${SHARE_BUILDS_FLAG}`] : []),
        ...(sharing.tlsOrNone === undefined ? [] : [`--${SHARE_TLS_CERT_FLAG}=${sharing.tlsOrNone.certificatePath}`, `--${SHARE_TLS_KEY_FLAG}=${sharing.tlsOrNone.privateKeyPath}`]),
    ];
}

export async function launchWindow(options: WindowLaunchOptions): Promise<number> {
    const buildsSite = options.build && options.remotePage === undefined;
    const mainProcess = buildsSite ? await checkedWindowSite(options.project) : await bundleMainProcess();
    if (options.project !== undefined) builtProjectSite(WEB_DIST, options.project);
    const electron = require("electron") as string;
    const forwardedFlags = [
        ...(options.smoke ? [SMOKE_FLAG] : []),
        ...(options.screenshot === undefined ? [] : [`--screenshot=${options.screenshot}`]),
        ...(options.smokeSteps === undefined ? [] : [`--smoke-steps=${options.smokeSteps}`]),
        ...(options.smokeTitle === undefined ? [] : [`--smoke-title=${options.smokeTitle}`]),
        ...(options.devicePixelRatio === undefined ? [] : [`--device-pixel-ratio=${options.devicePixelRatio}`]),
        ...sharingFlags(options.sharing),
        ...(options.remotePage === undefined ? [] : [`${REMOTE_PAGE_FLAG}=${options.remotePage}`]),
        ...(options.fingerprint === undefined ? [] : [`--${FINGERPRINT_PARAMETER}=${options.fingerprint}`]),
    ];
    const child = Bun.spawn([electron, mainProcess, `--dist=${WEB_DIST}`, `--page=${options.page}`, `--repo=${REPO_ROOT}`, `--bun=${process.execPath}`, ...forwardedFlags], {
        stdio: ["inherit", "inherit", "inherit"],
        env: electronEnvironment(),
    });
    return await child.exited;
}

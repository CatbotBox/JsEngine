import {isAbsolute, relative, resolve} from "path";
import {parseOptions} from "../cliArguments";
import {editorAppFolder, projectPagePath, withProjectQuery} from "../projectSites";
import {EDITOR_PAGE} from "../build/webDistFiles";
import {DEVICE_PIXEL_RATIO_OPTION, devicePixelRatioOf, launchWindow} from "../launch/windowLaunch";
import {declaredTargetDefaults, hasProjectManifest, projectFolderOf} from "../project";
import {REPO_ROOT, slashed} from "../repoPaths";
import {serveSite} from "../serve/devServer";
import {BACKEND_OPTION, backendFor, HOST_TARGETS, PROJECT_OPTION, targetOf} from "../targets";
import type {HostTarget} from "../targets";
import {KEEP_RUNNING, requireScope} from "./command";
import type {CommandResult} from "./command";

const OPTIONS = {
    project: PROJECT_OPTION,
    target: {kind: "value", values: HOST_TARGETS},
    backend: BACKEND_OPTION,
    app: {kind: "flag"},
    "no-build": {kind: "flag"},
    smoke: {kind: "flag"},
    screenshot: {kind: "value"},
    flows: {kind: "value"},
    "device-pixel-ratio": DEVICE_PIXEL_RATIO_OPTION,
} as const;

const PARENT_SEGMENT = "..";

interface EditorLaunch {
    readonly page: string;
    readonly siteProject?: string;
}

function editedProjectFolder(projectOption: string | undefined): string | undefined {
    if (projectOption !== undefined) return projectFolderOf(projectOption);
    const here = resolve(".");
    return hasProjectManifest(here) ? here : undefined;
}

function serverProjectPath(folder: string): string {
    const fromRepo = relative(REPO_ROOT, folder);
    const insideRepo = fromRepo.length > 0 && !isAbsolute(fromRepo) && !fromRepo.startsWith(PARENT_SEGMENT);
    return slashed(insideRepo ? fromRepo : folder);
}

function domEditorLaunch(requestedBackend: string | undefined, editedProjectPathOrNone: string | undefined): EditorLaunch {
    const backendOverride = requestedBackend === undefined ? "" : `?backend=${backendFor("editor", requestedBackend)}`;
    return {page: withProjectQuery(`${EDITOR_PAGE}${backendOverride}`, editedProjectPathOrNone)};
}

function editorAppLaunch(target: HostTarget, requestedBackend: string | undefined, editedProjectPathOrNone: string | undefined): EditorLaunch {
    const app = editorAppFolder();
    const defaults = declaredTargetDefaults(app, target);
    const sitePage = projectPagePath(app, backendFor(target, requestedBackend, defaults.backend), defaults.pixelScale);
    return {page: withProjectQuery(sitePage, editedProjectPathOrNone), siteProject: app};
}

export async function editCommand(args: readonly string[]): Promise<CommandResult> {
    const options = parseOptions("edit", args, OPTIONS);
    const target = targetOf(options.value("target"), HOST_TARGETS);
    const app = options.flag("app");
    requireScope(options, ["smoke", "screenshot", "flows"], target === "window", "--target window");
    requireScope(options, ["flows", "device-pixel-ratio"], options.flag("smoke"), "--smoke");
    requireScope(options, ["flows"], !app, "the DOM editor");
    const folder = editedProjectFolder(options.value("project"));
    const editedProjectPath = folder === undefined ? undefined : serverProjectPath(folder);
    const {page, siteProject} = app ? editorAppLaunch(target, options.value("backend"), editedProjectPath) : domEditorLaunch(options.value("backend"), editedProjectPath);
    const build = !options.flag("no-build");
    if (target === "window") return await launchWindow({page, build, project: siteProject, smoke: options.flag("smoke"), screenshot: options.value("screenshot"), flows: options.value("flows"), devicePixelRatio: devicePixelRatioOf(options)});
    serveSite({prod: false, build, isolated: true, open: page, project: siteProject});
    return KEEP_RUNNING;
}

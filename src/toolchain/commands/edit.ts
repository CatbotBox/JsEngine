import {isAbsolute, relative, resolve} from "path";
import {parseOptions, usageError} from "../cliArguments";
import {NESTED_PROJECT_PARAMETER} from "../../editor/model/editorNesting";
import {editorAppFolder, projectPagePath, withProjectQuery, withQueryParameter} from "../projectSites";
import {EDITOR_PAGE} from "../build/webDistFiles";
import {writeGeneratedFiles} from "../generate/generatedFiles";
import {reportGeneratedFiles} from "../generate/generatedFilesReport";
import {launchTerminalEditor, TERMINAL_EDITOR_NEEDS_BUN} from "../launch/terminalEditorLaunch";
import {DEVICE_PIXEL_RATIO_OPTION, devicePixelRatioOf, launchWindow} from "../launch/windowLaunch";
import {declaredTargetDefaults, hasProjectManifest, projectFolderOf} from "../project";
import {REPO_ROOT, slashed} from "../repoPaths";
import {serveSite, SourceChangeHandling} from "../serve/devServer";
import {BACKEND_OPTION, backendFor, EDIT_TARGETS, PROJECT_OPTION, targetOf} from "../targets";
import type {EditTarget, HostTarget} from "../targets";
import {KEEP_RUNNING, requireScope} from "./command";
import type {CommandResult} from "./command";

const OPTIONS = {
    project: PROJECT_OPTION,
    [NESTED_PROJECT_PARAMETER]: PROJECT_OPTION,
    target: {kind: "value", values: EDIT_TARGETS},
    backend: BACKEND_OPTION,
    app: {kind: "flag"},
    node: {kind: "flag"},
    "no-build": {kind: "flag"},
    smoke: {kind: "flag"},
    screenshot: {kind: "value"},
    flows: {kind: "value"},
    "device-pixel-ratio": DEVICE_PIXEL_RATIO_OPTION,
} as const;

const PARENT_SEGMENT = "..";
const TERMINAL_TARGET = "terminal" satisfies EditTarget;
const ENGINE_DRAWN_EDITOR = "the engine-drawn editor (--app or --target terminal)";

interface EditedProjectPaths {
    readonly editedOrNone: string | undefined;
    readonly nestedOrNone: string | undefined;
}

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

function editorAppLaunch(target: HostTarget, requestedBackend: string | undefined, projects: EditedProjectPaths): EditorLaunch {
    const app = editorAppFolder();
    const defaults = declaredTargetDefaults(app, target);
    const sitePage = projectPagePath(app, backendFor(target, requestedBackend, defaults.backend), defaults.pixelScale);
    return {page: withQueryParameter(withProjectQuery(sitePage, projects.editedOrNone), NESTED_PROJECT_PARAMETER, projects.nestedOrNone), siteProject: app};
}

async function editInTerminal(requestedBackend: string | undefined, projects: EditedProjectPaths): Promise<CommandResult> {
    backendFor(TERMINAL_TARGET, requestedBackend);
    reportGeneratedFiles(writeGeneratedFiles(editorAppFolder()), "regenerate");
    return await launchTerminalEditor(projects.editedOrNone, projects.nestedOrNone);
}

function serverProjectPathOf(projectOptionOrNone: string | undefined): string | undefined {
    return projectOptionOrNone === undefined ? undefined : serverProjectPath(projectFolderOf(projectOptionOrNone));
}

export async function editCommand(args: readonly string[]): Promise<CommandResult> {
    const options = parseOptions("edit", args, OPTIONS);
    const target = targetOf(options.value("target"), EDIT_TARGETS);
    const app = options.flag("app");
    requireScope(options, ["smoke", "screenshot", "flows"], target === "window", "--target window");
    requireScope(options, ["flows", "device-pixel-ratio"], options.flag("smoke"), "--smoke");
    requireScope(options, ["flows"], !app, "the DOM editor");
    requireScope(options, ["no-build"], target !== TERMINAL_TARGET, "--target web or window");
    requireScope(options, ["node"], target === TERMINAL_TARGET, "--target terminal");
    requireScope(options, [NESTED_PROJECT_PARAMETER], app || target === TERMINAL_TARGET, ENGINE_DRAWN_EDITOR);
    if (options.flag("node")) throw usageError(TERMINAL_EDITOR_NEEDS_BUN);
    const folder = editedProjectFolder(options.value("project"));
    const editedProjectPath = folder === undefined ? undefined : serverProjectPath(folder);
    const projects: EditedProjectPaths = {editedOrNone: editedProjectPath, nestedOrNone: serverProjectPathOf(options.value(NESTED_PROJECT_PARAMETER))};
    if (target === TERMINAL_TARGET) return await editInTerminal(options.value("backend"), projects);
    const {page, siteProject} = app ? editorAppLaunch(target, options.value("backend"), projects) : domEditorLaunch(options.value("backend"), editedProjectPath);
    const build = !options.flag("no-build");
    if (target === "window") return await launchWindow({page, build, project: siteProject, smoke: options.flag("smoke"), screenshot: options.value("screenshot"), flows: options.value("flows"), devicePixelRatio: devicePixelRatioOf(options)});
    serveSite({prod: false, build, isolated: true, open: page, project: siteProject, sourceChanges: app ? SourceChangeHandling.KeepPages : SourceChangeHandling.RebuildAndReloadPages});
    return KEEP_RUNNING;
}

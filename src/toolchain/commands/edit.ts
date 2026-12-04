import {isAbsolute, relative, resolve} from "path";
import {parseOptions, usageError} from "../cliArguments";
import type {ParsedOptions} from "../cliArguments";
import {DEFAULT_SHARE_HOST, DEFAULT_SHARE_PORT, SharedBuilds} from "../../editor/desktop";
import type {ProjectSharingSettings} from "../../editor/desktop";
import {NESTED_PROJECT_PARAMETER} from "../../editor/model/editorNesting";
import {PAIRING_CODE_PARAMETER} from "../../editor/project/projectServerApi";
import {editorAppFolder, projectPagePath, withProjectQuery, withQueryParameter} from "../projectSites";
import {EDITOR_PAGE} from "../build/webDistFiles";
import {writeGeneratedFiles} from "../generate/generatedFiles";
import {reportGeneratedFiles} from "../generate/generatedFilesReport";
import {launchTerminalEditor, TERMINAL_EDITOR_NEEDS_BUN, terminalConnectionArguments, terminalSharingArguments} from "../launch/terminalEditorLaunch";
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
    share: {kind: "flag"},
    host: {kind: "value"},
    port: {kind: "value"},
    "share-builds": {kind: "flag"},
    connect: {kind: "value"},
    code: {kind: "value"},
} as const;

const PARENT_SEGMENT = "..";
const TERMINAL_TARGET = "terminal" satisfies EditTarget;
const WEB_TARGET = "web" satisfies EditTarget;
const ENGINE_DRAWN_EDITOR = "the engine-drawn editor (--app or --target terminal)";
const SHARE_OPTIONS: readonly string[] = ["host", "port", "share-builds"];
const LOCAL_PROJECT_OPTIONS: readonly string[] = ["project", NESTED_PROJECT_PARAMETER, "share", "no-build"];
const CONNECT_TARGETS = "--target terminal or window (a browser opens the shared URL itself)";
const LOCAL_PROJECT_SCOPE = "editing a project on this machine (not --connect)";
const MAX_PORT = 65535;
const WEB_PROTOCOLS: readonly string[] = ["http:", "https:"];
const NO_PROJECTS: EditedProjectPaths = {editedOrNone: undefined, nestedOrNone: undefined};
export const SHARE_NEEDS_PROJECT = "--share shares one project: pass --project <dir> or run jsengine edit in a project folder";

interface EditedProjectPaths {
    readonly editedOrNone: string | undefined;
    readonly nestedOrNone: string | undefined;
}

interface EditorLaunch {
    readonly page: string;
    readonly siteProject?: string;
}

interface RemoteEditing {
    readonly origin: string;
    readonly pairingCodeOrNone: string | undefined;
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

function regenerateEditorApp(): void {
    reportGeneratedFiles(writeGeneratedFiles(editorAppFolder()), "regenerate");
}

function serverProjectPathOf(projectOptionOrNone: string | undefined): string | undefined {
    return projectOptionOrNone === undefined ? undefined : serverProjectPath(projectFolderOf(projectOptionOrNone));
}

export function sharePortOf(text: string | undefined): number {
    if (text === undefined) return DEFAULT_SHARE_PORT;
    const port = Number(text);
    if (text.trim().length === 0 || !Number.isInteger(port) || port < 0 || port > MAX_PORT) throw usageError(`--port must be a whole number from 0 to ${MAX_PORT}; got "${text}"`);
    return port;
}

export function connectedOriginOf(text: string): string {
    let url: URL | undefined;
    try {
        url = new URL(text);
    } catch {
        url = undefined;
    }
    if (url === undefined || !WEB_PROTOCOLS.includes(url.protocol)) throw usageError(`--connect takes the URL the sharing editor printed, e.g. http://192.168.1.20:${DEFAULT_SHARE_PORT}; got "${text}"`);
    return url.origin;
}

function sharingOf(options: ParsedOptions, folder: string | undefined, pagePath: string): ProjectSharingSettings | undefined {
    if (!options.flag("share")) return undefined;
    if (folder === undefined) throw usageError(SHARE_NEEDS_PROJECT);
    return {
        host: options.value("host") ?? DEFAULT_SHARE_HOST,
        port: sharePortOf(options.value("port")),
        builds: options.flag("share-builds") ? SharedBuilds.Allowed : SharedBuilds.Refused,
        projectFolder: folder,
        pagePathOrNone: pagePath,
    };
}

function remotePageOf(page: string, remote: RemoteEditing): string {
    return withQueryParameter(new URL(page, `${remote.origin}/`).href, PAIRING_CODE_PARAMETER, remote.pairingCodeOrNone);
}

async function editRemotely(options: ParsedOptions, target: EditTarget, remote: RemoteEditing): Promise<CommandResult> {
    const requestedBackend = options.value("backend");
    if (target === TERMINAL_TARGET) {
        backendFor(TERMINAL_TARGET, requestedBackend);
        regenerateEditorApp();
        return await launchTerminalEditor(undefined, undefined, terminalConnectionArguments({url: remote.origin, pairingCodeOrNone: remote.pairingCodeOrNone}));
    }
    const {page} = options.flag("app") ? editorAppLaunch(target, requestedBackend, NO_PROJECTS) : domEditorLaunch(requestedBackend, undefined);
    const remotePage = remotePageOf(page, remote);
    return await launchWindow({page, remotePage, build: false, smoke: options.flag("smoke"), screenshot: options.value("screenshot"), flows: options.value("flows"), devicePixelRatio: devicePixelRatioOf(options)});
}

function sharedPagePath(app: boolean, requestedBackend: string | undefined): string {
    return app ? editorAppLaunch(WEB_TARGET, requestedBackend, NO_PROJECTS).page : EDITOR_PAGE;
}

export async function editCommand(args: readonly string[]): Promise<CommandResult> {
    const options = parseOptions("edit", args, OPTIONS);
    const target = targetOf(options.value("target"), EDIT_TARGETS);
    const app = options.flag("app");
    const connectText = options.value("connect");
    requireScope(options, ["smoke", "screenshot", "flows"], target === "window", "--target window");
    requireScope(options, ["flows", "device-pixel-ratio"], options.flag("smoke"), "--smoke");
    requireScope(options, ["flows"], !app, "the DOM editor");
    requireScope(options, ["no-build"], target !== TERMINAL_TARGET, "--target web or window");
    requireScope(options, ["node"], target === TERMINAL_TARGET, "--target terminal");
    requireScope(options, [NESTED_PROJECT_PARAMETER], app || target === TERMINAL_TARGET, ENGINE_DRAWN_EDITOR);
    requireScope(options, SHARE_OPTIONS, options.flag("share"), "--share");
    requireScope(options, ["code"], connectText !== undefined, "--connect");
    requireScope(options, ["connect"], target !== WEB_TARGET, CONNECT_TARGETS);
    requireScope(options, LOCAL_PROJECT_OPTIONS, connectText === undefined, LOCAL_PROJECT_SCOPE);
    if (options.flag("node")) throw usageError(TERMINAL_EDITOR_NEEDS_BUN);
    if (connectText !== undefined) return await editRemotely(options, target, {origin: connectedOriginOf(connectText), pairingCodeOrNone: options.value("code")});
    const folder = editedProjectFolder(options.value("project"));
    const sharing = sharingOf(options, folder, sharedPagePath(app, options.value("backend")));
    const editedProjectPath = folder === undefined ? undefined : serverProjectPath(folder);
    const projects: EditedProjectPaths = {editedOrNone: editedProjectPath, nestedOrNone: serverProjectPathOf(options.value(NESTED_PROJECT_PARAMETER))};
    if (target === TERMINAL_TARGET) {
        backendFor(TERMINAL_TARGET, options.value("backend"));
        regenerateEditorApp();
        return await launchTerminalEditor(projects.editedOrNone, projects.nestedOrNone, sharing === undefined ? [] : terminalSharingArguments(sharing));
    }
    const {page, siteProject} = app ? editorAppLaunch(target, options.value("backend"), projects) : domEditorLaunch(options.value("backend"), editedProjectPath);
    const build = !options.flag("no-build");
    if (target === "window") return await launchWindow({page, build, project: siteProject, smoke: options.flag("smoke"), screenshot: options.value("screenshot"), flows: options.value("flows"), devicePixelRatio: devicePixelRatioOf(options), sharing});
    await serveSite({prod: false, build, isolated: true, open: page, project: siteProject, sourceChanges: app ? SourceChangeHandling.KeepPages : SourceChangeHandling.RebuildAndReloadPages, share: sharing});
    return KEEP_RUNNING;
}

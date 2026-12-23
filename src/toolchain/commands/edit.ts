import {createPrivateKey, X509Certificate} from "crypto";
import {readFileSync} from "fs";
import {isAbsolute, relative, resolve} from "path";
import {parseOptions, usageError} from "../cliArguments";
import type {ParsedOptions} from "../cliArguments";
import {DEFAULT_SHARE_HOST, DEFAULT_SHARE_PORT, FINGERPRINT_FORMS, normalizedFingerprint, SharedBuilds} from "../../editor/desktop";
import type {ProjectSharingSettings, ShareTlsFiles} from "../../editor/desktop";
import {DOM_EDITOR_OUTDATED_TEXT} from "../../editor/model/domEditorOutdated";
import {NESTED_PROJECT_PARAMETER} from "../../editor/model/editorNesting";
import {FINGERPRINT_PARAMETER, PAIRING_CODE_PARAMETER} from "../../editor/project/projectServerApi";
import {editorAppFolder, projectPagePath, withProjectQuery, withQueryParameter} from "../projectSites";
import {EDITOR_PAGE} from "../build/webDistFiles";
import {writeGeneratedFiles} from "../generate/generatedFiles";
import {reportGeneratedFiles} from "../generate/generatedFilesReport";
import {launchTerminalEditor, TERMINAL_EDITOR_NEEDS_BUN, terminalConnectionArguments} from "../launch/terminalEditorLaunch";
import {terminalSharingArguments} from "../launch/terminalEditorSharing";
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
    "smoke-steps": {kind: "value"},
    "device-pixel-ratio": DEVICE_PIXEL_RATIO_OPTION,
    share: {kind: "flag"},
    host: {kind: "value"},
    port: {kind: "value"},
    "share-builds": {kind: "flag"},
    "tls-cert": {kind: "value"},
    "tls-key": {kind: "value"},
    connect: {kind: "value"},
    code: {kind: "value"},
    [FINGERPRINT_PARAMETER]: {kind: "value"},
} as const;

const PARENT_SEGMENT = "..";
const TERMINAL_TARGET = "terminal" satisfies EditTarget;
const WEB_TARGET = "web" satisfies EditTarget;
const WINDOW_TARGET = "window" satisfies EditTarget;
const ENGINE_DRAWN_EDITOR = "the engine-drawn editor (--app or --target terminal)";
const TLS_CERT_OPTION = "tls-cert";
const TLS_KEY_OPTION = "tls-key";
const SHARE_OPTIONS: readonly string[] = ["host", "port", "share-builds", TLS_CERT_OPTION, TLS_KEY_OPTION];
const CONNECT_OPTIONS: readonly string[] = ["code", FINGERPRINT_PARAMETER];
const HTTPS_PROTOCOL = "https:";
const UTF8 = "utf8";
const LOCAL_PROJECT_OPTIONS: readonly string[] = ["project", NESTED_PROJECT_PARAMETER, "share", "no-build"];
const CONNECT_TARGETS = "--target terminal or window (a browser opens the shared URL itself)";
const LOCAL_PROJECT_SCOPE = "editing a project on this machine (not --connect)";
const MAX_PORT = 65535;
const WEB_PROTOCOLS: readonly string[] = ["http:", "https:"];
const NO_PROJECTS: EditedProjectPaths = {editedOrNone: undefined, nestedOrNone: undefined};
export const SHARE_NEEDS_PROJECT = "--share shares one project: pass --project <dir> or run jsengine edit in a project folder";
export const TLS_NEEDS_BOTH = "--tls-cert and --tls-key go together: pass the PEM certificate and its PEM private key (mkcert makes both)";
export const FINGERPRINT_NEEDS_HTTPS = "--fingerprint pins the certificate of an https:// share; connect with the https:// URL the sharing editor printed, or drop it";

interface EditedProjectPaths {
    readonly editedOrNone: string | undefined;
    readonly nestedOrNone: string | undefined;
}

export interface EditorLaunch {
    readonly page: string;
    readonly siteProject?: string;
}

interface RemoteEditing {
    readonly origin: string;
    readonly pairingCodeOrNone: string | undefined;
    readonly fingerprintOrNone: string | undefined;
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

function warnDomEditorOutdated(): void {
    console.warn(DOM_EDITOR_OUTDATED_TEXT);
}

function editorAppLaunch(target: HostTarget, requestedBackend: string | undefined, projects: EditedProjectPaths): EditorLaunch {
    const app = editorAppFolder();
    const defaults = declaredTargetDefaults(app, target);
    const sitePage = projectPagePath(app, backendFor(target, requestedBackend, defaults.backend), defaults.pixelScale);
    return {page: withQueryParameter(withProjectQuery(sitePage, projects.editedOrNone), NESTED_PROJECT_PARAMETER, projects.nestedOrNone), siteProject: app};
}

export function editorAppWindowLaunchFor(projectOption: string, requestedBackend: string): EditorLaunch {
    return editorAppLaunch(WINDOW_TARGET, requestedBackend, {editedOrNone: serverProjectPath(projectFolderOf(projectOption)), nestedOrNone: undefined});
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

function readPem(path: string, option: string): string {
    try {
        return readFileSync(path, UTF8);
    } catch (error) {
        throw usageError(`--${option} names a file that cannot be read: ${path} (${error instanceof Error ? error.message : String(error)})`);
    }
}

export function shareTlsFilesOf(certificateOption: string | undefined, privateKeyOption: string | undefined): ShareTlsFiles | undefined {
    if (certificateOption === undefined && privateKeyOption === undefined) return undefined;
    if (certificateOption === undefined || privateKeyOption === undefined) throw usageError(TLS_NEEDS_BOTH);
    const files: ShareTlsFiles = {certificatePath: resolve(certificateOption), privateKeyPath: resolve(privateKeyOption)};
    let certificate: X509Certificate;
    try {
        certificate = new X509Certificate(readPem(files.certificatePath, TLS_CERT_OPTION));
    } catch (error) {
        throw usageError(`--${TLS_CERT_OPTION} must be a PEM certificate: ${error instanceof Error ? error.message : String(error)}`);
    }
    let matches: boolean;
    try {
        matches = certificate.checkPrivateKey(createPrivateKey(readPem(files.privateKeyPath, TLS_KEY_OPTION)));
    } catch (error) {
        throw usageError(`--${TLS_KEY_OPTION} must be a PEM private key: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (!matches) throw usageError(`--${TLS_KEY_OPTION} is not the private key of the --${TLS_CERT_OPTION} certificate`);
    return files;
}

export function pinnedFingerprintOf(text: string | undefined, origin: string): string | undefined {
    if (text === undefined) return undefined;
    if (new URL(origin).protocol !== HTTPS_PROTOCOL) throw usageError(FINGERPRINT_NEEDS_HTTPS);
    const fingerprint = normalizedFingerprint(text);
    if (fingerprint === undefined) throw usageError(`--${FINGERPRINT_PARAMETER} takes the certificate's SHA-256 fingerprint as ${FINGERPRINT_FORMS}; got "${text}"`);
    return fingerprint;
}

function sharingOf(options: ParsedOptions, folder: string | undefined, pagePath: string): ProjectSharingSettings | undefined {
    if (!options.flag("share")) return undefined;
    if (folder === undefined) throw usageError(SHARE_NEEDS_PROJECT);
    const tlsOrNone = shareTlsFilesOf(options.value(TLS_CERT_OPTION), options.value(TLS_KEY_OPTION));
    return {
        host: options.value("host") ?? DEFAULT_SHARE_HOST,
        port: sharePortOf(options.value("port")),
        builds: options.flag("share-builds") ? SharedBuilds.Allowed : SharedBuilds.Refused,
        projectFolder: folder,
        pagePathOrNone: pagePath,
        ...(tlsOrNone === undefined ? {} : {tlsOrNone}),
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
        return await launchTerminalEditor(undefined, undefined, terminalConnectionArguments({url: remote.origin, pairingCodeOrNone: remote.pairingCodeOrNone, fingerprintOrNone: remote.fingerprintOrNone}));
    }
    const app = options.flag("app");
    if (!app) warnDomEditorOutdated();
    const {page} = app ? editorAppLaunch(target, requestedBackend, NO_PROJECTS) : domEditorLaunch(requestedBackend, undefined);
    const remotePage = remotePageOf(page, remote);
    return await launchWindow({
        page, remotePage, fingerprint: remote.fingerprintOrNone, build: false, smoke: options.flag("smoke"), screenshot: options.value("screenshot"), flows: options.value("flows"), devicePixelRatio: devicePixelRatioOf(options),
    });
}

function sharedPagePath(app: boolean, target: EditTarget, requestedBackend: string | undefined): string {
    if (target === TERMINAL_TARGET) return editorAppLaunch(WEB_TARGET, backendFor(TERMINAL_TARGET, requestedBackend), NO_PROJECTS).page;
    return app ? editorAppLaunch(WEB_TARGET, requestedBackend, NO_PROJECTS).page : EDITOR_PAGE;
}

export async function editCommand(args: readonly string[]): Promise<CommandResult> {
    const options = parseOptions("edit", args, OPTIONS);
    const target = targetOf(options.value("target"), EDIT_TARGETS);
    const app = options.flag("app");
    const connectText = options.value("connect");
    requireScope(options, ["smoke", "screenshot", "flows", "smoke-steps"], target === "window", "--target window");
    requireScope(options, ["flows", "smoke-steps", "device-pixel-ratio"], options.flag("smoke"), "--smoke");
    requireScope(options, ["flows"], !app, "the DOM editor");
    requireScope(options, ["no-build"], target !== TERMINAL_TARGET, "--target web or window");
    requireScope(options, ["node"], target === TERMINAL_TARGET, "--target terminal");
    requireScope(options, [NESTED_PROJECT_PARAMETER], app || target === TERMINAL_TARGET, ENGINE_DRAWN_EDITOR);
    requireScope(options, SHARE_OPTIONS, options.flag("share"), "--share");
    requireScope(options, CONNECT_OPTIONS, connectText !== undefined, "--connect");
    requireScope(options, ["connect"], target !== WEB_TARGET, CONNECT_TARGETS);
    requireScope(options, LOCAL_PROJECT_OPTIONS, connectText === undefined, LOCAL_PROJECT_SCOPE);
    if (options.flag("node")) throw usageError(TERMINAL_EDITOR_NEEDS_BUN);
    if (connectText !== undefined) {
        const origin = connectedOriginOf(connectText);
        return await editRemotely(options, target, {origin, pairingCodeOrNone: options.value("code"), fingerprintOrNone: pinnedFingerprintOf(options.value(FINGERPRINT_PARAMETER), origin)});
    }
    const folder = editedProjectFolder(options.value("project"));
    const sharing = sharingOf(options, folder, sharedPagePath(app, target, options.value("backend")));
    const editedProjectPath = folder === undefined ? undefined : serverProjectPath(folder);
    const projects: EditedProjectPaths = {editedOrNone: editedProjectPath, nestedOrNone: serverProjectPathOf(options.value(NESTED_PROJECT_PARAMETER))};
    if (target === TERMINAL_TARGET) {
        backendFor(TERMINAL_TARGET, options.value("backend"));
        regenerateEditorApp();
        return await launchTerminalEditor(projects.editedOrNone, projects.nestedOrNone, sharing === undefined ? [] : terminalSharingArguments(sharing));
    }
    if (!app) warnDomEditorOutdated();
    const {page, siteProject} = app ? editorAppLaunch(target, options.value("backend"), projects) : domEditorLaunch(options.value("backend"), editedProjectPath);
    const build = !options.flag("no-build");
    if (target === WINDOW_TARGET) {
        const smoke = options.flag("smoke"), screenshot = options.value("screenshot"), flows = options.value("flows"), smokeSteps = options.value("smoke-steps");
        return await launchWindow({page, build, project: siteProject, smoke, screenshot, flows, smokeSteps, devicePixelRatio: devicePixelRatioOf(options), sharing});
    }
    await serveSite({prod: false, build, isolated: true, open: page, project: siteProject, sourceChanges: app ? SourceChangeHandling.KeepPages : SourceChangeHandling.RebuildAndReloadPages, share: sharing});
    return KEEP_RUNNING;
}

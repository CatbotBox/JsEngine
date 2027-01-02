import {createHash} from "crypto";
import {existsSync, realpathSync} from "fs";
import {mkdir, readFile, readdir, realpath, rm, stat} from "fs/promises";
import {homedir, userInfo} from "os";
import {basename, dirname, join, relative, resolve, sep} from "path";
import {BLUEPRINT_FILE_SUFFIX, isBlueprintFile} from "../../engine/blueprints/blueprintFile";
import {errorFramesOf} from "../../engine/debugging/errorStack";
import {isProjectDataDocument, PROJECT_MANIFEST_FILE, validateProjectManifest} from "../../engine/project/projectManifest";
import type {ProjectManifestValidation} from "../../engine/project/projectManifest";
import type {NetworkTransportAcceptor} from "../../engine/network";
import {isProjectTarget, PROJECT_TARGETS} from "../../engine/project/projectTargets";
import type {ProjectTarget} from "../../engine/project/projectTargets";
import type {NewProjectTemplate} from "../project/newProjectTemplates";
import {expandedFolderPath, newProjectProblems, requestedTemplateOrProblem} from "./newProjectRun";
import {PROJECT_EXPORT_ROUTE} from "../project/projectLibraryApi";
import {isLeftOutOfProjectZips, projectZipOf} from "../project/projectZip";
import {isBlueprintReportRequest, PROJECT_BLUEPRINT_REPORT_ROUTE} from "../project/blueprintReportApi";
import type {BlueprintReportRequest, BlueprintReportResponse} from "../project/blueprintReportApi";
import {projectRelativePath} from "../../engine/project/projectPaths";
import {
    DEFAULT_GAME_TARGET,
    EDITOR_SETTINGS_FILE,
    editorSettingsOf,
    gameTargetProblem,
    isGameTarget,
    isNetworkPlaySettings,
    networkPlaySettingsProblem,
    parseEditorSettings,
} from "../project/editorSettings";
import type {EditorSettings, GameTarget} from "../project/editorSettings";
import {
    EDITOR_EXTENSIONS_BUNDLE_FILE,
    EDITOR_SETTINGS_UPDATE_METHOD,
    HTTP_FORBIDDEN,
    HTTP_NOT_FOUND,
    isBuildSuccess,
    PROJECT_API_PREFIX,
    PROJECT_EDITOR_SETTINGS_ROUTE,
    PROJECT_EVENT_BUILD_FAILED,
    PROJECT_EVENT_FILES_CHANGED,
    PROJECT_EVENT_REBUILT,
    PROJECT_FILE_USES_ROUTE,
    PROJECT_GENERATE_ROUTE,
    PROJECT_LATEST_BUILD_ROUTE,
    PROJECT_OPEN_EXTERNALLY_ROUTE,
    PROJECT_PACKAGE_ROUTE,
    PROJECT_SHARED_ROUTE,
    PROJECT_SHOW_IN_FOLDER_ROUTE,
    PROJECT_TARGET_REPORT_ROUTE,
    PROJECT_WORKER_FILE,
} from "../project/projectServerApi";
import type {
    BrowsedDirectory,
    BrowseResult,
    BuildProjectResult,
    BuiltProject,
    FilesChangedEvent,
    GenerateProjectReport,
    OpenProjectResult,
    PackageResult,
    PickFolderResult,
    ProjectApiError,
    ProjectCapabilities,
    TargetReportResult,
} from "../project/projectServerApi";
import type {ProjectEntry} from "../project/projectFileSystem";
import {filesUnder, fileUsesIn, mayNameProjectFiles} from "../project/projectFileUses";
import type {ProjectFileContents, ProjectFileUses} from "../project/projectFileUses";
import {isMoveFilesRequest, MOVE_REQUEST_PROBLEM, plannedUpdates, UsesChangedError} from "../project/projectFileMoves";
import type {FileMove, MoveFilesResult} from "../project/projectFileMoves";
import {
    CollabRole,
    PROJECT_SESSION_ROUTE,
    SESSION_EDITORS_EVENT,
} from "../project/collabProtocol";
import type {CollabEditorsEvent} from "../project/collabProtocol";
import {CollabRoom, VISITORS} from "../project/collabRoom";
import type {CollabJoinOptions} from "../project/collabRoom";
import {STREAMED_MEMBER_QUERY_PARAMETER} from "../project/streamedFrames";
import {HOSTED_GAME_QUERY_PARAMETER, HOSTED_GAME_ROUTE, hostedGameRequestOf, MAX_PLAYER_MESSAGE_BYTES} from "../project/hostedGameApi";
import {HOSTED_PORTS_TEXT} from "../../engine/network/gameServerRoutes";
import {receivedJsonOf} from "../../engine/network/receivedJson";
import {entityTagOf, ETAG_HEADER, IF_MATCH_HEADER, projectFileVersionOf, ProjectFileConflictError, throwIfVersionDiffers, versionOfEntityTag} from "../project/projectFileVersions";
import type {ProjectFileConflictBody, ProjectFileVersion} from "../project/projectFileVersions";
import {isSharingRequest, PROJECT_EVENT_SHARING_CHANGED, PROJECT_EVENT_SHARING_ENDED, PROJECT_SHARING_ROUTE, SHARING_ENDED, SHARING_REQUEST_PROBLEM} from "../project/sharingApi";
import type {SharingState, SharingVisitor} from "../project/sharingApi";
import {PROJECT_ALLOW_CONTROLS_ROUTE} from "../project/heldControls";
import type {AllowControlsResult} from "../project/heldControls";
import {ISOLATION_HEADERS, ServerSentEventChannel, watchFolder} from "../../hosts/desktop";
import type {FolderWatcher} from "../../hosts/desktop";
import {HttpError} from "./httpError";
import {OwnerKey} from "./ownerKey";
import {RememberedOthersWrites} from "./othersWrites";
import type {OthersWrites} from "./othersWrites";
import {isBuildInput, isCodeFile, slashed} from "./projectBuildInputs";
import {ProjectControls} from "./projectControls";
import {folderKey, isLinkedToCheckout} from "./projectLinks";
import type {ProjectSharingControl} from "./projectSharingControl";
import {StreamedSessions} from "./streamedSessions";
import {HostedGames} from "./hostedGames";
import {moveFiles} from "./projectFileMoving";
import type {AbsoluteMove} from "./projectFileMoving";
import {isUnfinishedSave, removeAbandonedSaves, saveFile, undefinedIfMissing} from "./savedFiles";
import {ToolchainServerClient} from "./toolchainServerClient";
import {spawnToolchainServer, watchSourceTree} from "./toolchainServerProcess";
import type {ToolchainServerStarter} from "./toolchainServerProcess";
import {openWithExternalEditor} from "./externalEditor";
import {isInGitFolder, isInsideDirectory} from "./projectPaths";
import {
    buildProjectEditorWorker,
    checkProjectTarget,
    EXIT_SUCCESS,
    failedTargetReport,
    generateProjectFiles,
    linesOf,
    packageProjectWindow,
    PROJECT_ARGUMENT,
    reportBlueprint,
    spawnToolchainCommand,
} from "./projectToolchain";
import type {BunLocation, ToolchainRunner} from "./projectToolchain";
import {errorText} from "../../engine/debugging/errorText";

export type ExternalOpener = (absolutePath: string) => Promise<void>;

export interface ProjectServerOptions {
    readonly repoRoot?: string;
    readonly bun: BunLocation;
    readonly pickFolder?: () => Promise<string | null>;
    readonly browse: boolean;
    readonly allowedHostnames?: readonly string[];
    readonly openExternally?: ExternalOpener;
    readonly showInFolder?: ExternalOpener;
    readonly runToolchain?: ToolchainRunner;
    readonly startToolchainServer?: ToolchainServerStarter;
    readonly ownerKey?: OwnerKey;
    readonly othersWrites?: OthersWrites;
    readonly nestedProjectOrNone?: string;
}

export type OwnerSharing = Pick<ProjectSharingControl, "state" | "change">;

export const LOOPBACK_HOSTNAMES: readonly string[] = ["localhost", "127.0.0.1", "[::1]"];

export const SharedBuilds = {
    Allowed: "allowed",
    Refused: "refused",
} as const;

export type SharedBuilds = typeof SharedBuilds[keyof typeof SharedBuilds];

export type ProjectAccess =
    | {readonly kind: "owner"}
    | {readonly kind: "shared"; readonly projectId: string; readonly builds: SharedBuilds; readonly role: CollabRole; readonly visitorId: string};

export const OWNER_ACCESS: ProjectAccess = {kind: "owner"};

export const SHARED_PROJECT_ONLY = "this server shares one project with other machines; open, create, browse and pick-folder belong to the owner's editor";
export const SHARED_BUILDS_REFUSED = "the owner shares this project without builds: your editor runs the owner's last build (the owner allows builds with jsengine edit --share-builds)";
export const OWNER_KEY_NEEDED = "only the owner's own editor page can do this: open the editor at the localhost address that jsengine edit printed, in a tab of its own";
export const SHARED_OWNER_ROUTE = "only the owner's editor does this on the owner's machine";
export const GUEST_WRITES_REFUSED = "a read-only guest reads the project and follows the session but cannot change files, settings or builds; ask the owner for an editor pairing code";

export const CONTROLS_HELD = "somebody else changed files these inspector controls are made of, so the owner's editor gets them only after the owner said yes";
export const UNNAMED_VISITOR = "A visitor";
export const WRITER_WITHOUT_KEY = "A script of a project, or an editor inside Play";

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_METHOD_NOT_ALLOWED = 405;
const HTTP_CONFLICT = 409;
const HTTP_INTERNAL_ERROR = 500;
const HTTP_SERVICE_UNAVAILABLE = 503;
const ADDRESS_HASH = "sha256";
const ADDRESS_HEX_DIGITS = 24;
const DIRECTORY_SIZE = 0;
const CHANGE_DEBOUNCE_MS = 200;
const REBUILD_DEBOUNCE_MS = 250;
const LINK_COMMAND = "link";
const SOURCE_DIRECTORY = "src";
const BUILD_OUTPUT_DIRECTORY = "dist";
const GIT_FOLDER = ".git";
const GIT_FOLDER_REFUSED = "belongs to git, whose settings can start programs; change it with git itself";
const IGNORED_LISTING_DIRECTORIES: ReadonlySet<string> = new Set([GIT_FOLDER, "node_modules", ".jsengine"]);
const IGNORED_CHANGE_DIRECTORIES: ReadonlySet<string> = new Set([GIT_FOLDER, "node_modules", ".jsengine", "dist"]);
const HIDDEN_DIRECTORY_PREFIXES: readonly string[] = [".", "$"];
const DRIVE_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const JSON_CONTENT_TYPE = "application/json; charset=utf-8";
const ZIP_CONTENT_TYPE = "application/zip";
const SCRIPT_CONTENT_TYPE = "text/javascript; charset=utf-8";
const BINARY_CONTENT_TYPE = "application/octet-stream";
const NO_STORE = "no-store";
const NO_EXTRA_HEADERS: Readonly<Record<string, string>> = {};
const FILE_SEGMENTS = 1;
const INNER_MANIFEST_SEGMENTS = 2;
const RECURSIVE = {recursive: true} as const;
const GAME_TARGET_SETTING = "gameTarget";
const NETWORK_SETTING = "network";
const TARGET_FIELD = "target";
const EDITOR_SETTING_KEYS: readonly string[] = [GAME_TARGET_SETTING, NETWORK_SETTING];
const EDITOR_SETTINGS_INDENT = 2;
const TRAILING_LINE_BREAK = "\n";
const PROJECT_ROOT_PATH = "";
const SHOW_IN_FOLDER_UNAVAILABLE = "this host cannot show files in their folder; that needs the desktop app";
const NO_SHARED_PROJECT = "this server shares no project; open one instead";
const BLUEPRINT_REPORT_BODY = `the request body must be {"path": "<project-relative ${BLUEPRINT_FILE_SUFFIX} path>", "text": "<the graph's text>"}, with an optional "paletteKey" string`;
const NOT_BUILT_YET = "this project has not been built yet; the owner's editor builds it when it opens the project";
const SHARED_GLOBAL_ROUTES: ReadonlySet<string> = new Set(["capabilities", PROJECT_SHARED_ROUTE]);
const BUILD_ROUTES: ReadonlySet<string> = new Set(["build", PROJECT_GENERATE_ROUTE, PROJECT_TARGET_REPORT_ROUTE, PROJECT_PACKAGE_ROUTE]);
const OWNER_ONLY_ROUTES: ReadonlySet<string> = new Set([PROJECT_OPEN_EXTERNALLY_ROUTE, PROJECT_SHOW_IN_FOLDER_ROUTE, PROJECT_ALLOW_CONTROLS_ROUTE]);
const OPEN_ROUTE = "open";
const OWNER_KEY_ROUTES: ReadonlySet<string> = new Set([PROJECT_SHARING_ROUTE, HOSTED_GAME_ROUTE, "pick-folder", "browse", OPEN_ROUTE, "create"]);
const HOSTED_GAME_REQUEST_PROBLEM = `the request body must be {"port": ${HOSTED_PORTS_TEXT}, "maxMessageBytes": 1 to ${MAX_PLAYER_MESSAGE_BYTES}}`;
const SHARING_UNAVAILABLE = "this editor cannot share projects; start it with jsengine edit";
const FILE_ROUTE = "file";
const WRITING_ROUTES: ReadonlySet<string> = new Set(["rename", "mkdir", ...BUILD_ROUTES]);
const FILE_READING_METHODS: ReadonlySet<string> = new Set(["GET", "HEAD"]);

function fileConflict(error: ProjectFileConflictError): Response {
    const body: ProjectFileConflictBody = {error: error.message, currentVersion: error.currentVersionOrNullIfMissing};
    return json(body, HTTP_CONFLICT);
}

function expectedVersionOf(request: Request): ProjectFileVersion | undefined {
    const tag = request.headers.get(IF_MATCH_HEADER);
    return tag === null ? undefined : versionOfEntityTag(tag);
}

async function currentFileVersion(absolute: string): Promise<ProjectFileVersion | null> {
    if (!await isFile(absolute)) return null;
    return await projectFileVersionOf(new Uint8Array(await readFile(absolute)));
}

interface ProjectPlace {
    readonly absolute: string;
    readonly real: string;
}

interface FileChange extends ProjectPlace {
    readonly path: string;
    readonly contentsOrUndefinedToRemove: Uint8Array | undefined;
    readonly expectedVersion: ProjectFileVersion | undefined;
    readonly otherOrOwner: string | undefined;
}

interface PossibleMove extends AbsoluteMove {
    readonly realFrom: string;
    readonly realTo: string;
}

interface OpenProject {
    readonly id: string;
    readonly folder: string;
    readonly controls: ProjectControls;
    readonly events: ServerSentEventChannel;
    readonly room: CollabRoom;
    shared: boolean;
    readonly pendingChanges: Set<string>;
    readonly pendingMoves: FileMove[];
    holdsChanges: boolean;
    readonly folderWatchers: FolderWatcher[];
    readonly inputWatchers: Map<string, FolderWatcher>;
    latestBuild: BuiltProject | undefined;
    bundlePath: string | undefined;
    inputs: ReadonlySet<string>;
    generatedTexts: ReadonlyMap<string, string | undefined>;
    gameTarget: GameTarget | undefined;
    buildChain: Promise<unknown>;
    fileChain: Promise<unknown>;
    changeTimer: ReturnType<typeof setTimeout> | undefined;
    rebuildTimer: ReturnType<typeof setTimeout> | undefined;
}

function json(value: unknown, status = HTTP_OK, extraHeaders: Readonly<Record<string, string>> = NO_EXTRA_HEADERS): Response {
    return new Response(JSON.stringify(value), {status, headers: {...ISOLATION_HEADERS, "Content-Type": JSON_CONTENT_TYPE, "Cache-Control": NO_STORE, ...extraHeaders}});
}

function failure(status: number, message: string, stack?: string): Response {
    const body: ProjectApiError = stack === undefined ? {error: message} : {error: message, stack};
    return json(body, status);
}

function byPath(a: ProjectEntry, b: ProjectEntry): number {
    return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
}

function isInInnerProject(projectFolder: string, path: string): boolean {
    const names = path.split("/");
    const folders = names.slice(0, names.at(-1) === PROJECT_MANIFEST_FILE ? -INNER_MANIFEST_SEGMENTS : -FILE_SEGMENTS);
    return folders.some((_name, index) => existsSync(join(projectFolder, ...folders.slice(0, index + 1), PROJECT_MANIFEST_FILE)));
}

async function projectFolderIn(folder: string): Promise<string | undefined> {
    if (await pathExists(join(folder, PROJECT_MANIFEST_FILE))) return folder;
    for (const child of await readdir(folder, {withFileTypes: true})) {
        if (!child.isDirectory() || IGNORED_LISTING_DIRECTORIES.has(child.name)) continue;
        const found = await projectFolderIn(join(folder, child.name));
        if (found !== undefined) return found;
    }
    return undefined;
}

async function pathExists(path: string): Promise<boolean> {
    try {
        await stat(path);
        return true;
    } catch {
        return false;
    }
}

async function isFile(path: string): Promise<boolean> {
    const info = await stat(path).catch(() => undefined);
    return info !== undefined && info.isFile();
}

function jsonObjectOf(text: string): {readonly [key: string]: unknown} {
    let body: unknown;
    try {
        body = receivedJsonOf(text);
    } catch {
        throw new HttpError(HTTP_BAD_REQUEST, "the request body must be JSON");
    }
    if (typeof body !== "object" || body === null) throw new HttpError(HTTP_BAD_REQUEST, "the request body must be a JSON object");
    return body as {readonly [key: string]: unknown};
}

async function jsonBody(request: Request): Promise<{readonly [key: string]: unknown}> {
    return jsonObjectOf(await request.text());
}

async function requestedGameTarget(request: Request): Promise<GameTarget | undefined> {
    const text = await request.text();
    if (text.trim().length === 0) return undefined;
    const gameTarget = jsonObjectOf(text)[GAME_TARGET_SETTING];
    if (gameTarget === undefined) return undefined;
    if (!isGameTarget(gameTarget)) throw new HttpError(HTTP_BAD_REQUEST, gameTargetProblem(gameTarget));
    return gameTarget;
}

function requestedTarget(body: {readonly [key: string]: unknown}): ProjectTarget {
    const target = body[TARGET_FIELD];
    if (!isProjectTarget(target)) throw new HttpError(HTTP_BAD_REQUEST, `"${TARGET_FIELD}" must be one of ${PROJECT_TARGETS.join(", ")}`);
    return target;
}

function requiredString(body: {readonly [key: string]: unknown}, key: string): string {
    const value = body[key];
    if (typeof value !== "string" || value.trim().length === 0) throw new HttpError(HTTP_BAD_REQUEST, `"${key}" must be a non-empty string`);
    return value;
}

function requiredPaths(body: {readonly [key: string]: unknown}): readonly string[] {
    const {paths} = body;
    if (!Array.isArray(paths) || !paths.every(path => typeof path === "string")) throw new HttpError(HTTP_BAD_REQUEST, `"paths" must be a list of strings`);
    return paths;
}

function stringField(body: {readonly [key: string]: unknown}, key: string): string {
    const value = body[key];
    if (typeof value !== "string") throw new HttpError(HTTP_BAD_REQUEST, `"${key}" must be a string`);
    return value;
}

function parsedObjectOrEmpty(text: string | undefined): {readonly [key: string]: unknown} {
    if (text === undefined) return {};
    try {
        const parsed = receivedJsonOf(text);
        return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? parsed as {readonly [key: string]: unknown} : {};
    } catch {
        return {};
    }
}

function requireMethod(request: Request, ...methods: readonly string[]): void {
    if (!methods.includes(request.method)) throw new HttpError(HTTP_METHOD_NOT_ALLOWED, `${request.method} is not allowed here; use ${methods.join(" or ")}`);
}

function isWriting(request: Request, action: string): boolean {
    if (WRITING_ROUTES.has(action)) return true;
    if (action === FILE_ROUTE) return !FILE_READING_METHODS.has(request.method);
    return action === PROJECT_EDITOR_SETTINGS_ROUTE && request.method === EDITOR_SETTINGS_UPDATE_METHOD;
}

function isHiddenDirectory(name: string): boolean {
    return HIDDEN_DIRECTORY_PREFIXES.some(prefix => name.startsWith(prefix));
}

function shortHashOf(contents: Uint8Array | string): string {
    return createHash(ADDRESS_HASH).update(contents).digest("hex").slice(0, ADDRESS_HEX_DIGITS);
}

function versionedUrl(url: string, bundle: Uint8Array): string {
    return `${url}?v=${shortHashOf(bundle)}`;
}

function localUserNameOrNone(): string | undefined {
    try {
        const name = userInfo().username.trim();
        return name.length === 0 ? undefined : name;
    } catch {
        return undefined;
    }
}

function browseRoots(): BrowsedDirectory[] {
    const home = homedir();
    const roots: BrowsedDirectory[] = [{name: "Home", path: home}];
    if (process.platform !== "win32") return [...roots, {name: "/", path: "/"}];
    for (const letter of DRIVE_LETTERS) {
        const drive = `${letter}:\\`;
        if (existsSync(drive)) roots.push({name: `${letter}:`, path: drive});
    }
    return roots;
}

export class ProjectServer {
    public readonly ownerKey: OwnerKey;
    private readonly projects = new Map<string, OpenProject>();
    private readonly idsByFolder = new Map<string, string>();
    private readonly streamedSessions = new StreamedSessions();
    private readonly hostedGames = new HostedGames();
    private readonly othersWrites: OthersWrites;
    private readonly nestedFolderOrNone: string | undefined;
    private readonly repoSource: string | undefined;
    private readonly repoBuildOutput: string | undefined;
    private readonly runToolchain: ToolchainRunner;
    private readonly toolchainServer: ToolchainServerClient | undefined;
    private sourceWatcher: FolderWatcher | undefined;
    private sharing: OwnerSharing | undefined;
    private siteChain: Promise<unknown> = Promise.resolve();

    public constructor(private readonly options: ProjectServerOptions) {
        this.ownerKey = options.ownerKey ?? new OwnerKey();
        this.othersWrites = options.othersWrites ?? new RememberedOthersWrites();
        this.nestedFolderOrNone = options.nestedProjectOrNone === undefined ? undefined : realpathSync(this.requestedFolder(options.nestedProjectOrNone));
        this.runToolchain = options.runToolchain ?? spawnToolchainCommand;
        this.repoSource = options.repoRoot === undefined ? undefined : join(options.repoRoot, SOURCE_DIRECTORY);
        this.repoBuildOutput = options.repoRoot === undefined ? undefined : join(options.repoRoot, BUILD_OUTPUT_DIRECTORY);
        this.toolchainServer = this.toolchainServerClient();
    }

    public handles(url: URL): boolean {
        return url.pathname.startsWith(PROJECT_API_PREFIX);
    }

    public capabilities(): ProjectCapabilities {
        const reason = this.buildUnavailableReason();
        const base = {build: reason === undefined, pickFolder: this.options.pickFolder !== undefined, browse: this.options.browse, showInFolder: this.options.showInFolder !== undefined, openExternally: true};
        return reason === undefined ? base : {...base, buildUnavailableReason: reason};
    }

    public bundlePathOf(id: string): string | undefined {
        return this.projects.get(id)?.bundlePath;
    }

    public async openProject(path: string): Promise<OpenProjectResult> {
        return await this.open(path);
    }

    public async handle(request: Request, access: ProjectAccess = OWNER_ACCESS): Promise<Response> {
        try {
            return await this.route(request, access);
        } catch (error) {
            if (error instanceof HttpError) return failure(error.status, error.message);
            if (error instanceof ProjectFileConflictError) return fileConflict(error);
            if (error instanceof UsesChangedError) return failure(HTTP_CONFLICT, error.message);
            return failure(HTTP_INTERNAL_ERROR, errorText(error), errorFramesOf(error) ?? errorFramesOf(new Error()));
        }
    }

    public isSessionPath(url: URL): boolean {
        if (!this.handles(url)) return false;
        const [, action, ...rest] = url.pathname.slice(PROJECT_API_PREFIX.length).split("/");
        return action === PROJECT_SESSION_ROUTE && rest.length === 0;
    }

    public sessionJoin(request: Request, access: ProjectAccess = OWNER_ACCESS): NetworkTransportAcceptor | Response {
        try {
            const url = new URL(request.url);
            if (!this.isSessionPath(url)) throw new HttpError(HTTP_NOT_FOUND, `${url.pathname} is not a collaboration session route`);
            const project = this.sessionProject(request, url, access);
            return project.room.acceptor(this.joinOptions(access));
        } catch (error) {
            if (error instanceof HttpError) return failure(error.status, error.message);
            return failure(HTTP_INTERNAL_ERROR, errorText(error));
        }
    }

    public shareProject(id: string): void {
        const project = this.projects.get(id);
        if (project === undefined || project.shared) return;
        project.shared = true;
        this.announceEditors(project);
    }

    public unshareProject(id: string): void {
        const project = this.projects.get(id);
        if (project === undefined || !project.shared) return;
        project.shared = false;
        project.events.send(PROJECT_EVENT_SHARING_ENDED, {}, VISITORS);
        project.events.close(VISITORS);
        project.room.refuseVisitors(SHARING_ENDED);
        this.announceEditors(project);
    }

    public visitorsOf(id: string): readonly SharingVisitor[] {
        const room = this.projects.get(id)?.room;
        return room === undefined ? [] : room.visitors.map(member => ({name: member.name, role: member.role, unsavedFiles: room.unsavedFilesOf(member)}));
    }

    public offerSharing(sharing: OwnerSharing): void {
        this.sharing = sharing;
    }

    public announceSharing(): void {
        for (const project of this.projects.values()) project.events.send(PROJECT_EVENT_SHARING_CHANGED, {});
    }

    private announceEditors(project: OpenProject): void {
        const announced: CollabEditorsEvent = {count: project.events.subscriberCount, shared: project.shared};
        project.events.send(SESSION_EDITORS_EVENT, announced);
    }

    public close(): void {
        for (const project of this.projects.values()) {
            this.stopWatching(project);
            project.events.close();
            project.room.close();
        }
        this.hostedGames.close();
        this.sourceWatcher?.close();
        this.sourceWatcher = undefined;
        this.toolchainServer?.close();
    }

    private toolchainServerClient(): ToolchainServerClient | undefined {
        const repoRoot = this.options.repoRoot;
        const bun = this.options.bun;
        if (repoRoot === undefined || !("path" in bun)) return undefined;
        return new ToolchainServerClient({
            repoRoot,
            bunPath: bun.path,
            sourceRoot: join(repoRoot, SOURCE_DIRECTORY),
            start: this.options.startToolchainServer ?? spawnToolchainServer,
            watchSources: watchSourceTree,
        });
    }

    private buildUnavailableReason(): string | undefined {
        if (this.options.repoRoot === undefined) return "building project code needs the JsEngine source tree; start the editor from the repository";
        const bun = this.options.bun;
        return "path" in bun ? undefined : bun.unavailableReason;
    }

    private allowed(request: Request, url: URL, access: ProjectAccess): boolean {
        const hostnames = this.options.allowedHostnames;
        if (access.kind === "owner" && hostnames !== undefined && !hostnames.includes(url.hostname)) return false;
        const origin = request.headers.get("origin");
        if (origin !== null && origin !== `${url.protocol}//${url.host}`) return false;
        return request.headers.get("sec-fetch-site") !== "cross-site";
    }

    private sharedCapabilities(builds: SharedBuilds, role: CollabRole): ProjectCapabilities {
        const own = this.capabilities();
        const guest = role === CollabRole.Guest;
        const buildsAllowed = builds === SharedBuilds.Allowed && !guest;
        const build = buildsAllowed && own.build;
        const reason = guest ? GUEST_WRITES_REFUSED : buildsAllowed ? own.buildUnavailableReason : SHARED_BUILDS_REFUSED;
        const base = {build, pickFolder: false, browse: false, showInFolder: false, openExternally: false, sharedProjectOnly: true, ...(guest ? {readOnlyGuest: true} : {})};
        return build || reason === undefined ? base : {...base, buildUnavailableReason: reason};
    }

    private refuseOutsideShare(request: Request, access: ProjectAccess, head: string, action: string | undefined): void {
        if (access.kind === "owner") return;
        if (action === undefined) {
            if (!SHARED_GLOBAL_ROUTES.has(head)) throw new HttpError(HTTP_FORBIDDEN, SHARED_PROJECT_ONLY);
            return;
        }
        if (decodeURIComponent(head) !== access.projectId) throw new HttpError(HTTP_FORBIDDEN, SHARED_PROJECT_ONLY);
        if (OWNER_ONLY_ROUTES.has(action)) throw new HttpError(HTTP_FORBIDDEN, SHARED_OWNER_ROUTE);
        if (access.role === CollabRole.Guest && isWriting(request, action)) throw new HttpError(HTTP_FORBIDDEN, GUEST_WRITES_REFUSED);
        if (BUILD_ROUTES.has(action) && access.builds !== SharedBuilds.Allowed) throw new HttpError(HTTP_FORBIDDEN, SHARED_BUILDS_REFUSED);
    }

    private async refuseWithoutOwnerKey(request: Request, head: string, action: string | undefined): Promise<void> {
        const guarded = action === undefined ? OWNER_KEY_ROUTES.has(head) : OWNER_ONLY_ROUTES.has(action);
        if (!guarded || this.ownerKey.isIn(request) || (action === undefined && head === OPEN_ROUTE && await this.namesNestedFolder(request))) return;
        throw new HttpError(HTTP_FORBIDDEN, OWNER_KEY_NEEDED);
    }

    private async namesNestedFolder(request: Request): Promise<boolean> {
        const nested = this.nestedFolderOrNone;
        if (nested === undefined || request.method !== "POST") return false;
        const {path} = parsedObjectOrEmpty(await request.clone().text());
        if (typeof path !== "string") return false;
        const asked = await realpath(this.requestedFolder(path)).catch(() => undefined);
        return asked !== undefined && folderKey(asked) === folderKey(nested);
    }

    private requireAllowed(request: Request, url: URL, access: ProjectAccess): void {
        if (!this.handles(url)) throw new HttpError(HTTP_NOT_FOUND, `${url.pathname} is not a project API route`);
        if (!this.allowed(request, url, access)) throw new HttpError(HTTP_FORBIDDEN, "project API requests must come from the editor page itself");
    }

    private projectOf(head: string): OpenProject {
        const id = decodeURIComponent(head);
        const project = this.projects.get(id);
        if (project === undefined) throw new HttpError(HTTP_NOT_FOUND, `unknown project id ${id}; open the project again`);
        return project;
    }

    private sessionProject(request: Request, url: URL, access: ProjectAccess): OpenProject {
        this.requireAllowed(request, url, access);
        const [head] = url.pathname.slice(PROJECT_API_PREFIX.length).split("/");
        this.refuseOutsideShare(request, access, head, PROJECT_SESSION_ROUTE);
        return this.projectOf(head);
    }

    private joinOptions(access: ProjectAccess): CollabJoinOptions {
        if (access.kind === "shared") return {role: access.role, visitorIdOrNone: access.visitorId};
        const name = localUserNameOrNone();
        return name === undefined ? {role: CollabRole.Editor} : {role: CollabRole.Editor, defaultName: name};
    }

    private async route(request: Request, access: ProjectAccess): Promise<Response> {
        const url = new URL(request.url);
        this.requireAllowed(request, url, access);
        const [head, action, ...rest] = url.pathname.slice(PROJECT_API_PREFIX.length).split("/");
        this.refuseOutsideShare(request, access, head, action);
        if (access.kind === "owner") await this.refuseWithoutOwnerKey(request, head, action);
        if (action === undefined) return await this.routeGlobal(head, request, url, access);
        const project = this.projectOf(head);
        switch (action) {
            case "files":
                requireMethod(request, "GET");
                return json(await this.listFiles(project));
            case "file":
                return await this.routeFile(project, request, rest.map(decodeURIComponent).join("/"), this.otherOrOwner(project, request, access));
            case "rename":
                requireMethod(request, "POST");
                return await this.renamePath(project, await jsonBody(request), this.otherOrOwner(project, request, access));
            case "mkdir":
                requireMethod(request, "POST");
                await mkdir(await this.confinedPath(project, requiredString(await jsonBody(request), "path")), RECURSIVE);
                return json({});
            case PROJECT_FILE_USES_ROUTE:
                requireMethod(request, "POST");
                return json(await this.fileUses(project, requiredPaths(await jsonBody(request))));
            case "build":
                requireMethod(request, "POST");
                return json(await this.buildForEveryone(project, await requestedGameTarget(request)));
            case PROJECT_GENERATE_ROUTE:
                requireMethod(request, "POST");
                return json(await this.generate(project));
            case PROJECT_BLUEPRINT_REPORT_ROUTE:
                requireMethod(request, "POST");
                return json(await this.blueprintReport(project, await jsonBody(request)));
            case PROJECT_TARGET_REPORT_ROUTE:
                requireMethod(request, "POST");
                return json(await this.targetReport(project, requestedTarget(await jsonBody(request))));
            case PROJECT_PACKAGE_ROUTE:
                requireMethod(request, "POST");
                return json(await this.packageWindow(project));
            case PROJECT_OPEN_EXTERNALLY_ROUTE:
                requireMethod(request, "POST");
                await this.openExternally(project, requiredString(await jsonBody(request), "path"));
                return json({});
            case PROJECT_SHOW_IN_FOLDER_ROUTE:
                requireMethod(request, "POST");
                await this.showInFolder(project, stringField(await jsonBody(request), "path"));
                return json({});
            case PROJECT_EDITOR_SETTINGS_ROUTE:
                requireMethod(request, "GET", EDITOR_SETTINGS_UPDATE_METHOD);
                if (request.method === "GET") return json(await this.editorSettings(project));
                return json(await this.updateEditorSettings(project, await jsonBody(request)));
            case PROJECT_EXPORT_ROUTE:
                requireMethod(request, "GET");
                return new Response(await this.projectZip(project), {headers: {...ISOLATION_HEADERS, "Content-Type": ZIP_CONTENT_TYPE, "Cache-Control": NO_STORE}});
            case PROJECT_LATEST_BUILD_ROUTE:
                requireMethod(request, "GET");
                return json(this.latestBuildOf(project));
            case PROJECT_WORKER_FILE:
                requireMethod(request, "GET");
                return await this.workerBundle(project);
            case EDITOR_EXTENSIONS_BUNDLE_FILE:
                requireMethod(request, "GET");
                return this.editorExtensionsBundle(project, access);
            case PROJECT_ALLOW_CONTROLS_ROUTE:
                requireMethod(request, "POST");
                return json(this.allowControls(project, requiredString(await jsonBody(request), "revision")));
            case "events":
                requireMethod(request, "GET");
                return project.events.respond(request, ISOLATION_HEADERS, access.kind === "shared" ? VISITORS : undefined);
            case PROJECT_SESSION_ROUTE:
                requireMethod(request, "GET", "POST");
                if (request.method === "GET") return this.streamedSessions.open(project.id, request, project.room.acceptor(this.joinOptions(access)), ISOLATION_HEADERS);
                await this.streamedSessions.deliver(project.id, url.searchParams.get(STREAMED_MEMBER_QUERY_PARAMETER), request);
                return json({});
            default:
                throw new HttpError(HTTP_NOT_FOUND, `unknown project route ${action}`);
        }
    }

    private async sharedProject(access: ProjectAccess): Promise<OpenProjectResult> {
        const project = access.kind === "shared" ? this.projects.get(access.projectId) : undefined;
        if (project === undefined) throw new HttpError(HTTP_NOT_FOUND, NO_SHARED_PROJECT);
        return {id: project.id, path: basename(project.folder), validation: await this.validate(project)};
    }

    private async ownSharing(request: Request): Promise<SharingState> {
        const sharing = this.sharing;
        if (sharing === undefined) throw new HttpError(HTTP_NOT_FOUND, SHARING_UNAVAILABLE);
        if (request.method === "GET") return sharing.state();
        const wanted = await jsonBody(request);
        if (!isSharingRequest(wanted)) throw new HttpError(HTTP_BAD_REQUEST, SHARING_REQUEST_PROBLEM);
        return await sharing.change(wanted, projectId => this.projectOf(projectId).folder);
    }

    private async hostedGame(request: Request, url: URL): Promise<Response> {
        if (url.searchParams.has(HOSTED_GAME_QUERY_PARAMETER)) {
            await this.hostedGames.deliver(request);
            return json({});
        }
        const wanted = hostedGameRequestOf(await request.text());
        if (wanted === undefined) throw new HttpError(HTTP_BAD_REQUEST, HOSTED_GAME_REQUEST_PROBLEM);
        return await this.hostedGames.open(request, wanted, ISOLATION_HEADERS);
    }

    private async routeGlobal(route: string, request: Request, url: URL, access: ProjectAccess): Promise<Response> {
        switch (route) {
            case "capabilities":
                requireMethod(request, "GET");
                return json(access.kind === "shared" ? this.sharedCapabilities(access.builds, access.role) : this.capabilities());
            case PROJECT_SHARED_ROUTE:
                requireMethod(request, "GET");
                return json(await this.sharedProject(access));
            case PROJECT_SHARING_ROUTE:
                requireMethod(request, "GET", "POST");
                return json(await this.ownSharing(request));
            case HOSTED_GAME_ROUTE:
                requireMethod(request, "POST");
                return await this.hostedGame(request, url);
            case "pick-folder": {
                requireMethod(request, "POST");
                const pick = this.options.pickFolder;
                if (pick === undefined) throw new HttpError(HTTP_NOT_FOUND, "this host has no native folder picker");
                const result: PickFolderResult = {path: await pick()};
                return json(result);
            }
            case "browse":
                requireMethod(request, "GET");
                if (!this.options.browse) throw new HttpError(HTTP_NOT_FOUND, "this host does not offer folder browsing");
                return json(await this.browse(url.searchParams.get("path")));
            case OPEN_ROUTE:
                requireMethod(request, "POST");
                return json(await this.open(requiredString(await jsonBody(request), "path")));
            case "create": {
                requireMethod(request, "POST");
                const body = await jsonBody(request);
                const template = requestedTemplateOrProblem(body.template);
                if (typeof template !== "string") throw new HttpError(HTTP_BAD_REQUEST, template.problem);
                return json(await this.create(requiredString(body, "path"), requiredString(body, "name"), template));
            }
            default:
                throw new HttpError(HTTP_NOT_FOUND, `unknown project route ${route}`);
        }
    }

    private otherOrOwner(project: OpenProject, request: Request, access: ProjectAccess): string | undefined {
        if (access.kind === "shared") return project.room.visitorNameOrNone(access.visitorId) ?? UNNAMED_VISITOR;
        return this.ownerKey.isIn(request) ? undefined : WRITER_WITHOUT_KEY;
    }

    private async routeFile(project: OpenProject, request: Request, path: string, otherOrOwner: string | undefined): Promise<Response> {
        requireMethod(request, "GET", "PUT", "DELETE");
        const {absolute, real} = await this.confinedPlace(project, path);
        if (request.method === "GET") {
            const info = await stat(absolute).catch(() => undefined);
            if (info === undefined || !info.isFile()) throw new HttpError(HTTP_NOT_FOUND, `${path} is not a file in the project`);
            const contents = new Uint8Array(await readFile(absolute));
            return new Response(contents, {
                headers: {...ISOLATION_HEADERS, "Content-Type": BINARY_CONTENT_TYPE, "Cache-Control": NO_STORE, [ETAG_HEADER]: entityTagOf(await projectFileVersionOf(contents))},
            });
        }
        const contentsOrUndefinedToRemove = request.method === "PUT" ? new Uint8Array(await request.arrayBuffer()) : undefined;
        return await this.onFileChain(project, () => this.changeFile({absolute, real, path, contentsOrUndefinedToRemove, expectedVersion: expectedVersionOf(request), otherOrOwner}));
    }

    private onFileChain<T>(project: OpenProject, work: () => Promise<T>): Promise<T> {
        const run = project.fileChain.then(work);
        project.fileChain = run.catch(() => undefined);
        return run;
    }

    private async changeFile({absolute, real, path, contentsOrUndefinedToRemove, expectedVersion, otherOrOwner}: FileChange): Promise<Response> {
        if (expectedVersion !== undefined) throwIfVersionDiffers(path, await currentFileVersion(absolute), expectedVersion);
        if (contentsOrUndefinedToRemove === undefined) {
            const info = await stat(absolute).catch(() => undefined);
            if (info === undefined) throw new HttpError(HTTP_NOT_FOUND, `${path} does not exist in the project`);
            const innerProject = info.isDirectory() ? await projectFolderIn(absolute) : undefined;
            if (innerProject !== undefined) throw new HttpError(HTTP_FORBIDDEN, `${path} is not deleted: ${slashed(join(path, relative(absolute, innerProject)))} is another project`);
            await rm(absolute, RECURSIVE);
            return json({});
        }
        if (otherOrOwner !== undefined) this.othersWrites.note({absolutePath: real, who: otherOrOwner});
        await mkdir(dirname(absolute), RECURSIVE);
        await saveFile(absolute, contentsOrUndefinedToRemove);
        return json({}, HTTP_OK, {[ETAG_HEADER]: entityTagOf(await projectFileVersionOf(contentsOrUndefinedToRemove))});
    }

    private async renamePath(project: OpenProject, body: {readonly [key: string]: unknown}, otherOrOwner: string | undefined): Promise<Response> {
        if (!isMoveFilesRequest(body)) throw new HttpError(HTTP_BAD_REQUEST, MOVE_REQUEST_PROBLEM);
        return await this.onFileChain(project, async () => {
            const moves = await Promise.all(body.moves.map(move => this.possibleMove(project, move)));
            if (new Set(moves.map(({absoluteTo}) => absoluteTo)).size < moves.length) throw new HttpError(HTTP_BAD_REQUEST, "two files or folders cannot get the same name");
            project.holdsChanges = true;
            try {
                const {files, read} = await this.readFilesNamingPaths(project);
                const planned = await plannedUpdates(files, read, body);
                const updated = planned.map(each => each.updated), result: MoveFilesResult = {updated};
                const outdatedNotes = this.noteMoves(moves);
                if (otherOrOwner !== undefined) {
                    for (const absolutePath of [...moves.map(({realTo}) => realTo), ...updated.map(({path}) => join(project.folder, path))]) this.othersWrites.note({absolutePath, who: otherOrOwner});
                }
                await moveFiles(project.folder, moves, planned);
                this.othersWrites.forget(outdatedNotes);
                for (const path of [...moves.flatMap(({from, to}) => [from, to]), ...updated.map(each => each.path)]) project.pendingChanges.add(path);
                project.pendingMoves.push(...body.moves);
                return json(result);
            } finally {
                project.holdsChanges = false;
                if (project.pendingChanges.size > 0) this.announceChangesSoon(project);
            }
        });
    }

    private noteMoves(moves: readonly PossibleMove[]): readonly string[] {
        return this.othersWrites.all().flatMap(({id, writeOrUnreadable}) => {
            const write = writeOrUnreadable, move = write === undefined ? undefined : moves.find(({realFrom}) => isInsideDirectory(realFrom, write.absolutePath));
            if (write === undefined || move === undefined) return [];
            this.othersWrites.note({absolutePath: join(move.realTo, relative(move.realFrom, write.absolutePath)), who: write.who});
            return [id];
        });
    }

    private async possibleMove(project: OpenProject, {from, to}: FileMove): Promise<PossibleMove> {
        const {absolute: absoluteFrom, real: realFrom} = await this.confinedPlace(project, from), {absolute: absoluteTo, real: realTo} = await this.confinedPlace(project, to);
        if (!await pathExists(absoluteFrom)) throw new HttpError(HTTP_NOT_FOUND, `${from} does not exist in the project`);
        if (await pathExists(absoluteTo)) throw new HttpError(HTTP_CONFLICT, `${to} already exists`);
        if (isInsideDirectory(absoluteFrom, absoluteTo)) throw new HttpError(HTTP_BAD_REQUEST, `cannot move ${from} into itself`);
        return {from, to, absoluteFrom, absoluteTo, realFrom, realTo};
    }

    private async readFilesNamingPaths(project: OpenProject): Promise<{readonly files: readonly string[]; readonly read: readonly ProjectFileContents[]}> {
        const files = (await this.listFiles(project)).filter(entry => entry.kind === "file").map(entry => entry.path);
        return {files, read: await Promise.all(files.filter(mayNameProjectFiles).map(async path => ({path, contents: new Uint8Array(await readFile(join(project.folder, path)))})))};
    }

    private async projectZip(project: OpenProject): Promise<Uint8Array<ArrayBuffer>> {
        const files = (await this.listFiles(project)).filter(({path, kind}) => kind === "file" && !isLeftOutOfProjectZips(path));
        return await projectZipOf(basename(project.folder), await Promise.all(files.map(async ({path, mtimeMs}) => ({path, bytes: new Uint8Array(await readFile(join(project.folder, path))), modifiedMs: mtimeMs}))));
    }

    private async fileUses(project: OpenProject, paths: readonly string[]): Promise<ProjectFileUses> {
        const {files, read} = await this.readFilesNamingPaths(project);
        const used = filesUnder(paths, files), found = await fileUsesIn(read, used);
        return {...found, unsavedEdits: project.room.unsavedEditsIn(new Set([...used, ...found.dataFiles.map(({path}) => path)]))};
    }

    private async openExternally(project: OpenProject, path: string): Promise<void> {
        const absolute = await this.confinedPath(project, path);
        const info = await stat(absolute).catch(() => undefined);
        if (info === undefined || !info.isFile()) throw new HttpError(HTTP_NOT_FOUND, `${path} is not a file in the project`);
        await (this.options.openExternally ?? openWithExternalEditor)(absolute);
    }

    private async showInFolder(project: OpenProject, path: string): Promise<void> {
        const show = this.options.showInFolder;
        if (show === undefined) throw new HttpError(HTTP_NOT_FOUND, SHOW_IN_FOLDER_UNAVAILABLE);
        const absolute = path === PROJECT_ROOT_PATH ? project.folder : await this.confinedPath(project, path);
        if (!await pathExists(absolute)) throw new HttpError(HTTP_NOT_FOUND, `${path} does not exist in the project`);
        await show(absolute);
    }

    private async editorSettingsText(project: OpenProject): Promise<string | undefined> {
        return await readFile(await this.confinedPath(project, EDITOR_SETTINGS_FILE), "utf8").catch(() => undefined);
    }

    private async editorSettings(project: OpenProject): Promise<EditorSettings> {
        return parseEditorSettings(await this.editorSettingsText(project));
    }

    private async updateEditorSettings(project: OpenProject, body: {readonly [key: string]: unknown}): Promise<EditorSettings> {
        const unknown = Object.keys(body).find(key => !EDITOR_SETTING_KEYS.includes(key));
        if (unknown !== undefined) throw new HttpError(HTTP_BAD_REQUEST, `"${unknown}" is not an editor setting; the settings are ${EDITOR_SETTING_KEYS.join(", ")}`);
        const gameTarget = body[GAME_TARGET_SETTING];
        if (gameTarget !== undefined && !isGameTarget(gameTarget)) throw new HttpError(HTTP_BAD_REQUEST, gameTargetProblem(gameTarget));
        const network = body[NETWORK_SETTING];
        if (network !== undefined && !isNetworkPlaySettings(network)) throw new HttpError(HTTP_BAD_REQUEST, networkPlaySettingsProblem(network));
        return await this.onFileChain(project, async () => {
            const merged = {...parsedObjectOrEmpty(await this.editorSettingsText(project)), ...body};
            const path = await this.confinedPath(project, EDITOR_SETTINGS_FILE);
            await mkdir(dirname(path), RECURSIVE);
            await saveFile(path, JSON.stringify(merged, null, EDITOR_SETTINGS_INDENT) + TRAILING_LINE_BREAK);
            return editorSettingsOf(merged);
        });
    }

    private async confinedPath(project: OpenProject, path: string): Promise<string> {
        return (await this.confinedPlace(project, path)).absolute;
    }

    private async confinedPlace(project: OpenProject, path: string): Promise<ProjectPlace> {
        const inside = projectRelativePath(path);
        if (inside === undefined) throw new HttpError(HTTP_BAD_REQUEST, `${JSON.stringify(path)} is not a path inside the project folder`);
        const absolute = resolve(project.folder, ...inside.split("/"));
        if (!isInsideDirectory(project.folder, absolute)) throw new HttpError(HTTP_BAD_REQUEST, `${path} leaves the project folder`);
        let existing = absolute;
        while (!await pathExists(existing) && isInsideDirectory(project.folder, dirname(existing)) && dirname(existing) !== existing) existing = dirname(existing);
        const existingTarget = await realpath(existing);
        if (!isInsideDirectory(project.folder, existingTarget)) throw new HttpError(HTTP_FORBIDDEN, `${path} leaves the project folder through a link`);
        if ([absolute, existingTarget].some(target => isInGitFolder(relative(project.folder, target)))) throw new HttpError(HTTP_FORBIDDEN, `${path} ${GIT_FOLDER_REFUSED}`);
        return {absolute, real: join(existingTarget, relative(existing, absolute))};
    }

    private async listFiles(project: OpenProject): Promise<ProjectEntry[]> {
        const entries: ProjectEntry[] = [];
        const walk = async (directory: string, prefix: string): Promise<void> => {
            for (const child of await readdir(directory, {withFileTypes: true})) {
                if (child.isSymbolicLink() || isUnfinishedSave(child.name)) continue;
                const path = prefix.length === 0 ? child.name : `${prefix}/${child.name}`;
                const absolute = join(directory, child.name);
                if (child.isDirectory() && IGNORED_LISTING_DIRECTORIES.has(child.name)) continue;
                const info = await stat(absolute).catch(undefinedIfMissing);
                if (info === undefined) continue;
                if (child.isDirectory()) {
                    const isOtherProject = await pathExists(join(absolute, PROJECT_MANIFEST_FILE));
                    entries.push({path, kind: "directory", size: DIRECTORY_SIZE, mtimeMs: info.mtimeMs, ...isOtherProject ? {isOtherProject} : {}});
                    if (!isOtherProject) await walk(absolute, path).catch(undefinedIfMissing);
                } else if (child.isFile()) {
                    entries.push({path, kind: "file", size: info.size, mtimeMs: info.mtimeMs});
                }
            }
        };
        await walk(project.folder, "");
        return entries.sort(byPath);
    }

    private async browse(requested: string | null): Promise<BrowseResult> {
        const path = requested === null || requested.trim().length === 0 ? homedir() : this.requestedFolder(requested);
        const info = await stat(path).catch(() => undefined);
        if (info === undefined || !info.isDirectory()) throw new HttpError(HTTP_NOT_FOUND, `${path} is not a folder`);
        let children;
        try {
            children = await readdir(path, {withFileTypes: true});
        } catch (error) {
            throw new HttpError(HTTP_FORBIDDEN, `cannot read ${path}: ${errorText(error)}`);
        }
        const directories = children
            .filter(child => child.isDirectory() && !isHiddenDirectory(child.name))
            .map(child => ({name: child.name, path: join(path, child.name)}))
            .sort((a, b) => a.name.localeCompare(b.name, undefined, {sensitivity: "base"}));
        const parent = dirname(path);
        return {path, parent: parent === path ? null : parent, directories, roots: browseRoots()};
    }

    private requestedFolder(path: string): string {
        return expandedFolderPath(this.options.repoRoot ?? process.cwd(), path);
    }

    private async folderOf(path: string): Promise<string> {
        const absolute = this.requestedFolder(path);
        const info = await stat(absolute).catch(() => undefined);
        if (info === undefined || !info.isDirectory()) throw new HttpError(HTTP_NOT_FOUND, `${absolute} is not a folder`);
        return await realpath(absolute);
    }

    private projectFor(folder: string): OpenProject {
        const key = folderKey(folder);
        const known = this.idsByFolder.get(key);
        if (known !== undefined) return this.projects.get(known)!;
        const id = this.ownerKey.codeOf(key).slice(0, ADDRESS_HEX_DIGITS);
        const project: OpenProject = {
            id,
            folder,
            controls: new ProjectControls(folder, this.othersWrites),
            events: new ServerSentEventChannel({
                onFirstSubscriber: () => this.startWatching(project),
                onLastUnsubscribed: () => this.stopWatching(project),
                onSubscriberCountChanged: () => this.announceEditors(project),
            }),
            room: new CollabRoom(),
            shared: false,
            pendingChanges: new Set(),
            pendingMoves: [],
            holdsChanges: false,
            folderWatchers: [],
            inputWatchers: new Map(),
            latestBuild: undefined,
            bundlePath: undefined,
            inputs: new Set(),
            generatedTexts: new Map(),
            gameTarget: undefined,
            buildChain: Promise.resolve(),
            fileChain: Promise.resolve(),
            changeTimer: undefined,
            rebuildTimer: undefined,
        };
        this.projects.set(id, project);
        this.idsByFolder.set(key, id);
        return project;
    }

    private async validate(project: OpenProject): Promise<ProjectManifestValidation> {
        const text = await readFile(join(project.folder, PROJECT_MANIFEST_FILE), "utf8").catch(() => undefined);
        return validateProjectManifest(text, path => {
            const absolute = resolve(project.folder, path);
            return isInsideDirectory(project.folder, absolute) && existsSync(absolute);
        });
    }

    private async open(path: string): Promise<OpenProjectResult> {
        const folder = await this.folderOf(path);
        await this.linkUnlinkedProject(folder);
        await removeAbandonedSaves(folder).catch(error => console.warn(`Could not remove the abandoned saves in ${folder}: ${errorText(error)}`));
        const project = this.projectFor(folder);
        return {id: project.id, path: project.folder, validation: await this.validate(project)};
    }

    private async create(path: string, name: string, template: NewProjectTemplate): Promise<OpenProjectResult> {
        const repoRoot = this.options.repoRoot;
        const bun = this.options.bun;
        if (repoRoot === undefined || !("path" in bun)) throw new HttpError(HTTP_INTERNAL_ERROR, `a new project is made by jsengine new, which this editor cannot run: ${this.buildUnavailableReason()}`);
        const folder = this.requestedFolder(path);
        const problems = await newProjectProblems({repoRoot, bunPath: bun.path, folder, name, template}, this.runToolchain);
        if (problems.length > 0) throw new HttpError(HTTP_CONFLICT, problems.join("\n"));
        return await this.open(folder);
    }

    private async linkUnlinkedProject(folder: string): Promise<void> {
        const repoRoot = this.options.repoRoot;
        const bun = this.options.bun;
        if (repoRoot === undefined || !("path" in bun)) return;
        if (!await isFile(join(folder, PROJECT_MANIFEST_FILE))) return;
        if (await isLinkedToCheckout(folder, repoRoot)) return;
        await this.linkEnginePackages(repoRoot, bun.path, folder);
    }

    private async linkEnginePackages(repoRoot: string, bunPath: string, folder: string): Promise<void> {
        const run = await this.runToolchain(repoRoot, bunPath, [LINK_COMMAND, PROJECT_ARGUMENT, folder]);
        if (run.exitCode === EXIT_SUCCESS) return;
        const output = linesOf(`${run.stdout}\n${run.stderr}`).join("\n");
        throw new HttpError(HTTP_INTERNAL_ERROR, `jsengine ${LINK_COMMAND} exited with ${run.exitCode}, so ${folder} cannot resolve the engine packages${output.length > 0 ? `: ${output}` : ""}`);
    }

    private build(project: OpenProject, requested?: GameTarget): Promise<BuildProjectResult> {
        if (requested !== undefined) project.gameTarget = requested;
        const chosen = project.gameTarget;
        const run = project.buildChain.then(() => this.runBuild(project, chosen));
        project.buildChain = run.catch(() => undefined);
        return run;
    }

    private async buildForEveryone(project: OpenProject, requested: GameTarget | undefined): Promise<BuildProjectResult> {
        const formerUrl = project.latestBuild?.workerUrl;
        const result = await this.build(project, requested);
        if (isBuildSuccess(result) && result.workerUrl !== formerUrl) project.events.send(PROJECT_EVENT_REBUILT, result);
        return result;
    }

    private generate(project: OpenProject): Promise<GenerateProjectReport> {
        const run = project.buildChain.then(() => this.runGenerate(project));
        project.buildChain = run.catch(() => undefined);
        return run;
    }

    private async runGenerate(project: OpenProject): Promise<GenerateProjectReport> {
        const repoRoot = this.options.repoRoot;
        const bun = this.options.bun;
        const toolchain = this.toolchainServer;
        const unavailable = this.buildUnavailableReason();
        if (unavailable !== undefined || repoRoot === undefined || !("path" in bun) || toolchain === undefined) return {ok: false, errors: [unavailable ?? "generating is unavailable"]};
        return await generateProjectFiles({repoRoot, bunPath: bun.path, folder: project.folder}, toolchain);
    }

    private async blueprintReport(project: OpenProject, body: {readonly [key: string]: unknown}): Promise<BlueprintReportResponse> {
        if (!isBlueprintReportRequest(body)) throw new HttpError(HTTP_BAD_REQUEST, BLUEPRINT_REPORT_BODY);
        await this.confinedPath(project, body.path);
        const path = projectRelativePath(body.path);
        if (path === undefined || !isBlueprintFile(path)) throw new HttpError(HTTP_BAD_REQUEST, `${JSON.stringify(body.path)} is not a ${BLUEPRINT_FILE_SUFFIX} file in the project`);
        const toolchain = this.toolchainServer;
        const unavailable = this.buildUnavailableReason();
        if (unavailable !== undefined || toolchain === undefined) throw new HttpError(HTTP_SERVICE_UNAVAILABLE, unavailable ?? "blueprint reports are unavailable");
        const reported: BlueprintReportRequest = body.paletteKey === undefined ? {path, text: body.text} : {path, text: body.text, paletteKey: body.paletteKey};
        return await reportBlueprint(project.folder, reported, toolchain);
    }

    private onSiteChain<T>(work: () => Promise<T>): Promise<T> {
        const run = this.siteChain.then(work);
        this.siteChain = run.catch(() => undefined);
        return run;
    }

    private targetReport(project: OpenProject, target: ProjectTarget): Promise<TargetReportResult> {
        return this.onSiteChain(async () => {
            const repoRoot = this.options.repoRoot;
            const bun = this.options.bun;
            const unavailable = this.buildUnavailableReason();
            if (unavailable !== undefined || repoRoot === undefined || !("path" in bun)) return {report: failedTargetReport(target, [unavailable ?? "building is unavailable"]), output: []};
            return await checkProjectTarget({repoRoot, bunPath: bun.path, folder: project.folder, target}, this.runToolchain);
        });
    }

    private packageWindow(project: OpenProject): Promise<PackageResult> {
        return this.onSiteChain(async () => {
            const repoRoot = this.options.repoRoot;
            const bun = this.options.bun;
            const unavailable = this.buildUnavailableReason();
            if (unavailable !== undefined || repoRoot === undefined || !("path" in bun)) return {ok: false, output: [unavailable ?? "packaging is unavailable"]};
            return await packageProjectWindow({repoRoot, bunPath: bun.path, folder: project.folder}, this.runToolchain);
        });
    }

    private async rememberedGameTarget(project: OpenProject): Promise<GameTarget> {
        project.gameTarget ??= (await this.editorSettings(project)).gameTarget ?? DEFAULT_GAME_TARGET;
        return project.gameTarget;
    }

    private async runBuild(project: OpenProject, chosen: GameTarget | undefined): Promise<BuildProjectResult> {
        const repoRoot = this.options.repoRoot;
        const bun = this.options.bun;
        const toolchain = this.toolchainServer;
        const unavailable = this.buildUnavailableReason();
        if (unavailable !== undefined || repoRoot === undefined || !("path" in bun) || toolchain === undefined) return {errors: [unavailable ?? "building is unavailable"]};
        const validation = await this.validate(project);
        if (!validation.ok) return {errors: validation.problems};
        const gameTarget = chosen ?? await this.rememberedGameTarget(project);
        const outcome = await buildProjectEditorWorker({repoRoot, bunPath: bun.path, folder: project.folder, gameTarget}, toolchain);
        project.generatedTexts = await this.readGeneratedFiles(project, outcome.generatedFiles);
        if (!outcome.ok) return {errors: outcome.errors};
        project.bundlePath = outcome.bundlePath;
        project.inputs = new Set(outcome.inputs.map(input => this.pathKey(input)));
        if (project.events.subscriberCount > 0) this.watchInputs(project, outcome.inputs);
        const projectRoute = `${PROJECT_API_PREFIX}${encodeURIComponent(project.id)}`;
        const {editorExtensions, generatedFiles} = outcome;
        const controls = editorExtensions === undefined ? undefined : {source: new Uint8Array(await readFile(editorExtensions.bundlePath)), inputs: editorExtensions.inputs, generatedFiles};
        project.controls.built(controls);
        const editorExtensionsUrl = controls === undefined ? {} : {editorExtensionsUrl: versionedUrl(`${projectRoute}/${EDITOR_EXTENSIONS_BUNDLE_FILE}`, controls.source)};
        project.latestBuild = {workerUrl: versionedUrl(`${projectRoute}/${PROJECT_WORKER_FILE}`, await readFile(outcome.bundlePath)), gameTarget, ...editorExtensionsUrl, warnings: outcome.warnings, typeDiagnostics: outcome.typeDiagnostics ?? []};
        return this.latestBuildOf(project);
    }

    private latestBuildOf({latestBuild, controls}: OpenProject): BuiltProject {
        if (latestBuild === undefined) throw new HttpError(HTTP_NOT_FOUND, NOT_BUILT_YET);
        const held = controls.heldOrNone;
        return held === undefined ? latestBuild : {...latestBuild, heldControls: held};
    }

    private allowControls({controls}: OpenProject, revision: string): AllowControlsResult {
        return {heldOrNull: controls.allow(revision) ?? null};
    }

    private async workerBundle(project: OpenProject): Promise<Response> {
        const bundle = project.bundlePath;
        if (bundle === undefined || !await pathExists(bundle)) throw new HttpError(HTTP_NOT_FOUND, "this project has not been built yet; POST build first");
        return new Response(new Uint8Array(await readFile(bundle)), {
            headers: {...ISOLATION_HEADERS, "Content-Type": SCRIPT_CONTENT_TYPE, "Cache-Control": NO_STORE},
        });
    }

    private editorExtensionsBundle({controls}: OpenProject, access: ProjectAccess): Response {
        const source = controls.sourceOrNone;
        if (source === undefined) throw new HttpError(HTTP_NOT_FOUND, `this project has no editor extensions bundle: name a module in "editorExtensions" in ${PROJECT_MANIFEST_FILE} and build it`);
        if (access.kind === "owner" && controls.heldOrNone !== undefined) throw new HttpError(HTTP_FORBIDDEN, CONTROLS_HELD);
        return new Response(source, {
            headers: {...ISOLATION_HEADERS, "Content-Type": SCRIPT_CONTENT_TYPE, "Cache-Control": NO_STORE},
        });
    }

    private pathKey(path: string): string {
        const absolute = resolve(path);
        return process.platform === "win32" ? absolute.toLowerCase() : absolute;
    }

    private startWatching(project: OpenProject): void {
        try {
            project.folderWatchers.push(watchFolder(project.folder, {
                depth: "tree",
                skipsFolder: path => IGNORED_CHANGE_DIRECTORIES.has(path),
                changed: path => {
                    if (path !== undefined) this.projectFileChanged(project, path);
                },
                failed: error => console.warn(`Stopped watching ${project.folder}: ${errorText(error)}`),
            }));
        } catch (error) {
            console.warn(`Could not watch ${project.folder}: ${errorText(error)}`);
        }
        this.ensureSourceWatcher();
        this.watchInputs(project, [...project.inputs]);
    }

    private stopWatching(project: OpenProject): void {
        for (const watcher of project.folderWatchers.splice(0)) watcher.close();
        for (const watcher of project.inputWatchers.values()) watcher.close();
        project.inputWatchers.clear();
        if (project.changeTimer !== undefined) clearTimeout(project.changeTimer);
        if (project.rebuildTimer !== undefined) clearTimeout(project.rebuildTimer);
        project.changeTimer = undefined;
        project.rebuildTimer = undefined;
        project.pendingChanges.clear();
        if ([...this.projects.values()].every(each => each.events.subscriberCount === 0)) {
            this.sourceWatcher?.close();
            this.sourceWatcher = undefined;
        }
    }

    private ensureSourceWatcher(): void {
        const source = this.repoSource;
        if (this.sourceWatcher !== undefined || source === undefined || !existsSync(source)) return;
        try {
            this.sourceWatcher = watchFolder(source, {
                depth: "tree",
                changed: path => {
                    if (path === undefined || !isCodeFile(path)) return;
                    const changed = this.pathKey(join(source, path));
                    for (const project of this.projects.values()) {
                        if (project.events.subscriberCount > 0 && project.bundlePath !== undefined && project.inputs.has(changed)) this.scheduleRebuild(project);
                    }
                },
                failed: error => console.warn(`Stopped watching ${source}: ${errorText(error)}`),
            });
        } catch (error) {
            console.warn(`Could not watch ${source}: ${errorText(error)}`);
        }
    }

    private watchInputs(project: OpenProject, inputs: readonly string[]): void {
        const outside = (directory: string) => !isInsideDirectory(project.folder, directory)
            && (this.repoSource === undefined || !isInsideDirectory(this.repoSource, directory))
            && (this.repoBuildOutput === undefined || !isInsideDirectory(this.repoBuildOutput, directory))
            && !directory.split(sep).includes("node_modules");
        const wanted = new Set(inputs.map(input => dirname(resolve(input))).filter(outside));
        for (const [directory, watcher] of [...project.inputWatchers]) {
            if (wanted.has(directory)) continue;
            watcher.close();
            project.inputWatchers.delete(directory);
        }
        for (const directory of wanted) {
            if (project.inputWatchers.has(directory) || !existsSync(directory)) continue;
            try {
                const watcher = watchFolder(directory, {
                    depth: "folder-only",
                    changed: path => {
                        if (path === undefined) return;
                        const changed = this.pathKey(join(directory, path));
                        if (project.bundlePath !== undefined && project.inputs.has(changed)) this.scheduleRebuild(project);
                    },
                    failed: () => watcher.close(),
                });
                project.inputWatchers.set(directory, watcher);
            } catch (error) {
                console.warn(`Could not watch ${directory}: ${errorText(error)}`);
            }
        }
    }

    private projectFileChanged(project: OpenProject, filename: string): void {
        const path = slashed(filename);
        if (IGNORED_CHANGE_DIRECTORIES.has(path.split("/")[0]) || isUnfinishedSave(path)) return;
        project.pendingChanges.add(path);
        if (!project.holdsChanges) this.announceChangesSoon(project);
    }

    private announceChangesSoon(project: OpenProject): void {
        if (project.changeTimer !== undefined) clearTimeout(project.changeTimer);
        project.changeTimer = setTimeout(() => {
            project.changeTimer = undefined;
            if (!project.holdsChanges) void this.announceChanges(project);
        }, CHANGE_DEBOUNCE_MS);
    }

    private async announceChanges(project: OpenProject): Promise<void> {
        const paths = [...project.pendingChanges].filter(changed => !isInInnerProject(project.folder, changed)).sort();
        const moves = project.pendingMoves.splice(0);
        project.pendingChanges.clear();
        if (paths.length === 0) return;
        await project.room.changedOnDisk(paths, path => currentFileVersion(join(project.folder, path)).catch(() => null));
        const event: FilesChangedEvent = moves.length === 0 ? {paths} : {paths, moves};
        project.events.send(PROJECT_EVENT_FILES_CHANGED, event);
        if (project.bundlePath === undefined) return;
        const codePaths = paths.filter(isBuildInput);
        if (codePaths.length > 0) void this.rebuildForCodeChanges(project, codePaths);
        if (paths.some(isProjectDataDocument)) void this.regenerateForDataChanges(project);
    }

    private async regenerateForDataChanges(project: OpenProject): Promise<void> {
        const report = await this.generate(project);
        if (!report.ok) {
            project.events.send(PROJECT_EVENT_BUILD_FAILED, {errors: report.errors});
            return;
        }
        if (report.written.length > 0) await this.rebuildForCodeChanges(project, report.written);
    }

    private async rebuildForCodeChanges(project: OpenProject, paths: readonly string[]): Promise<void> {
        const onlyGeneratedFiles = paths.every(path => project.generatedTexts.has(path));
        if (onlyGeneratedFiles && await this.generatedFilesAsLastBuilt(project, paths)) return;
        this.scheduleRebuild(project);
    }

    private async readGeneratedFiles(project: OpenProject, paths: readonly string[]): Promise<Map<string, string | undefined>> {
        const texts = await Promise.all(paths.map(path => readFile(join(project.folder, path), "utf8").catch(() => undefined)));
        return new Map(paths.map((path, index) => [path, texts[index]]));
    }

    private async generatedFilesAsLastBuilt(project: OpenProject, paths: readonly string[]): Promise<boolean> {
        await project.buildChain;
        const current = await this.readGeneratedFiles(project, paths);
        return paths.every(path => current.get(path) === project.generatedTexts.get(path));
    }

    private scheduleRebuild(project: OpenProject): void {
        if (project.rebuildTimer !== undefined) clearTimeout(project.rebuildTimer);
        project.rebuildTimer = setTimeout(() => {
            project.rebuildTimer = undefined;
            void this.build(project).then(result => {
                if (isBuildSuccess(result)) project.events.send(PROJECT_EVENT_REBUILT, result);
                else project.events.send(PROJECT_EVENT_BUILD_FAILED, {errors: result.errors});
            }, error => project.events.send(PROJECT_EVENT_BUILD_FAILED, {errors: [errorText(error)]}));
        }, REBUILD_DEBOUNCE_MS);
    }
}

export function createProjectServer(options: ProjectServerOptions): ProjectServer {
    return new ProjectServer(options);
}

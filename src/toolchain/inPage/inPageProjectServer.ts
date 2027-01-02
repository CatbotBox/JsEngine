import {join} from "path";
import {HttpError} from "../../editor/desktop/httpError";
import {isBuildInput} from "../../editor/desktop/projectBuildInputs";
import {isBlueprintReportRequest, PROJECT_BLUEPRINT_REPORT_ROUTE} from "../../editor/project/blueprintReportApi";
import {DEFAULT_GAME_TARGET, EDITOR_SETTINGS_FILE, editorSettingsOf, isGameTarget, parseEditorSettings} from "../../editor/project/editorSettings";
import type {EditorSettings, GameTarget} from "../../editor/project/editorSettings";
import type {AllowControlsResult} from "../../editor/project/heldControls";
import {PROJECT_ALLOW_CONTROLS_ROUTE} from "../../editor/project/heldControls";
import {isMoveFilesRequest, MOVE_REQUEST_PROBLEM, UsesChangedError} from "../../editor/project/projectFileMoves";
import {entityTagOf, ETAG_HEADER, IF_MATCH_HEADER, ProjectFileConflictError, projectFileVersionOf, versionOfEntityTag} from "../../editor/project/projectFileVersions";
import type {ProjectFileConflictBody, ProjectFileVersion} from "../../editor/project/projectFileVersions";
import {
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
    PROJECT_PACKAGE_ROUTE,
    PROJECT_TARGET_REPORT_ROUTE,
    PROJECT_WORKER_FILE,
} from "../../editor/project/projectServerApi";
import type {BuildProjectResult, BuiltProject, FilesChangedEvent, GenerateProjectReport, OpenProjectResult, PackageResult, ProjectCapabilities} from "../../editor/project/projectServerApi";
import {LibraryAction, PROJECT_EXPORT_ROUTE, PROJECT_LIBRARY_ROUTE} from "../../editor/project/projectLibraryApi";
import type {LibraryProject} from "../../editor/project/projectLibraryApi";
import {isLeftOutOfProjectZips} from "../../editor/project/projectZip";
import {isNewProjectTemplate} from "../../editor/project/newProjectTemplates";
import {isBlueprintFile} from "../../engine/blueprints/blueprintFile";
import {errorText} from "../../engine/debugging/errorText";
import {isProjectDataDocument, PROJECT_MANIFEST_FILE, validateProjectManifest} from "../../engine/project/projectManifest";
import type {ProjectManifestValidation} from "../../engine/project/projectManifest";
import {ServerSentEventChannel} from "../../hosts/desktop/serverSentEvents";
import type {MemoryFileSystem} from "../files/memoryFileSystem";
import {InPageProjectFiles} from "./inPageProjectFiles";
import {FolderFileChangedError, folderProblemText, FolderWatch} from "../../hosts/web/folders";
import type {FolderHandle, FolderWatchSources} from "../../hosts/web/folders";
import {GENERATED_FOLDER} from "../../engine/project/projectPaths";
import {FolderProject} from "./folderProject";
import type {EntryChanges, ShownChanges} from "./projectStore";
import type {InPageToolchain} from "./inPageToolchain";
import {MEMORY_PROJECTS_FOLDER} from "./memoryProjectsFolder";
import {ProjectLibraryKeeper} from "./projectLibraryKeeper";
import type {ProjectLibraryOptions} from "./projectLibraryKeeper";

export interface InPageProjectServerOptions extends Omit<ProjectLibraryOptions, "nowMs"> {
    readonly fileSystem: MemoryFileSystem;
    readonly toolchain: () => Promise<InPageToolchain>;
    readonly folderWatch: FolderWatchSources;
    readonly nowMs?: () => number;
    readonly lookAfterMs?: number;
}

interface OpenFolder {
    readonly contents: FolderProject;
    watchOrNone: FolderWatch | undefined;
    changedPathsOrAll: Set<string> | undefined;
    lookWaits: boolean;
    closed: boolean;
}

interface InPageProject {
    stored: LibraryProject;
    readonly files: InPageProjectFiles;
    readonly events: ServerSentEventChannel;
    readonly folderOrNone: OpenFolder | undefined;
    gameTarget: GameTarget | undefined;
    latestBuild: BuiltProject | undefined;
    latestCode: string;
    rebuildWaits: boolean;
    lastBuildFailed: boolean;
}

type JsonBody = Readonly<Record<string, unknown>>;

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_METHOD_NOT_ALLOWED = 405;
const HTTP_CONFLICT = 409;
const HTTP_INTERNAL_ERROR = 500;
const HTTP_NOT_IMPLEMENTED = 501;
const NO_HEADERS: Readonly<Record<string, string>> = {};
const SETTINGS_INDENT = 2;
const LOOK_AFTER_MS = 200;
const EVERYTHING = undefined;
const FOLDERS_BUILT_INTO: readonly string[] = [`${GENERATED_FOLDER}/`, "dist/"];
const EDITOR_FILES = ".jsengine";
const CLOSED_AFTER_SILENCE_MS = 5000;
const ZIP_CONTENT_TYPE = "application/zip";
const SCRIPT_CONTENT_TYPE = "text/javascript";
const CAPABILITIES: ProjectCapabilities = {build: true, pickFolder: false, browse: false, showInFolder: false};
const NOTHING_HELD: AllowControlsResult = {heldOrNull: null};

export const NOT_IN_A_BROWSER = "The editor on a website cannot do this yet; the editor you run on your own computer can.";

export const LOOKED_AT_ONLY = "This project is shown without running its code, so it cannot be changed. Run its code first: File > Run This Project's Code.";

function json(body: unknown, status = HTTP_OK, headers = NO_HEADERS): Response {
    return new Response(JSON.stringify(body), {status, headers: {"Content-Type": "application/json", ...headers}});
}

async function jsonBody(request: Request): Promise<JsonBody> {
    const parsed = await request.json().catch(() => undefined) as unknown;
    if (typeof parsed !== "object" || parsed === null) throw new HttpError(HTTP_BAD_REQUEST, "the request body must be a JSON object");
    return parsed as JsonBody;
}

function textField(body: JsonBody, name: string): string {
    const value = body[name];
    if (typeof value !== "string" || value.length === 0) throw new HttpError(HTTP_BAD_REQUEST, `the request needs "${name}"`);
    return value;
}

function numberField(body: JsonBody, name: string): number {
    const value = body[name];
    if (typeof value !== "number") throw new HttpError(HTTP_BAD_REQUEST, `the request needs "${name}", a number`);
    return value;
}

function openFolderOf(handle: FolderHandle): OpenFolder {
    return {contents: new FolderProject(handle), watchOrNone: undefined, changedPathsOrAll: undefined, lookWaits: false, closed: false};
}

function pathsField({paths}: JsonBody): readonly string[] {
    if (!Array.isArray(paths) || !paths.every(path => typeof path === "string")) throw new HttpError(HTTP_BAD_REQUEST, "the request needs \"paths\", a list of project paths");
    return paths;
}

function zipAnswer(zip: Uint8Array<ArrayBuffer>): Response {
    return new Response(zip, {headers: {"Content-Type": ZIP_CONTENT_TYPE}});
}

function expectedVersionOf(request: Request): ProjectFileVersion | undefined {
    const tag = request.headers.get(IF_MATCH_HEADER);
    return tag === null ? undefined : versionOfEntityTag(tag);
}

function failure(error: unknown): Response {
    if (error instanceof HttpError) return json({error: error.message}, error.status);
    if (error instanceof ProjectFileConflictError) {
        const conflict: ProjectFileConflictBody = {error: error.message, currentVersion: error.currentVersionOrNullIfMissing};
        return json(conflict, HTTP_CONFLICT);
    }
    if (error instanceof UsesChangedError) return json({error: error.message}, HTTP_CONFLICT);
    return json({error: errorText(error)}, HTTP_INTERNAL_ERROR);
}

export class InPageProjectServer {
    private readonly projects = new Map<string, InPageProject>();
    private readonly nowMs: () => number;
    private readonly library: ProjectLibraryKeeper;
    private chain: Promise<unknown> = Promise.resolve();

    public constructor(private readonly options: InPageProjectServerOptions) {
        this.nowMs = options.nowMs ?? Date.now;
        this.library = new ProjectLibraryKeeper({...options, nowMs: this.nowMs});
    }

    public handle(request: Request): Promise<Response> {
        return this.route(request).catch(failure);
    }

    private async route(request: Request): Promise<Response> {
        const {pathname} = new URL(request.url);
        if (!pathname.startsWith(PROJECT_API_PREFIX)) throw new HttpError(HTTP_NOT_FOUND, `${pathname} is not a project address`);
        const [head, action, ...rest] = pathname.slice(PROJECT_API_PREFIX.length).split("/"), {method} = request;
        if (head === PROJECT_LIBRARY_ROUTE) return await this.inTurn(() => this.libraryRoute(action, request));
        if (action === undefined) return await this.globalRoute(`${method} ${head}`, request);
        const project = this.projects.get(decodeURIComponent(head));
        if (project === undefined) throw new HttpError(HTTP_NOT_FOUND, `no open project ${head}`);
        if (action === "events" && method === "GET") return project.events.respond(request, NO_HEADERS);
        if (action === "file") return await this.inTurn(() => this.fileRoute(project, request, rest.map(decodeURIComponent).join("/")));
        return await this.inTurn(() => this.projectRoute(project, `${method} ${action}`, request));
    }

    private async globalRoute(route: string, request: Request): Promise<Response> {
        switch (route) {
            case "GET capabilities":
                return json(CAPABILITIES);
            case "POST open":
                return json(await this.inTurn(async () => this.open(textField(await jsonBody(request), "path"))));
            case "POST create": {
                const body = await jsonBody(request), {template} = body;
                if (!isNewProjectTemplate(template)) throw new HttpError(HTTP_BAD_REQUEST, "the request names no template the editor knows");
                return json(await this.inTurn(async () => this.open((await this.library.create({name: textField(body, "name"), template})).id)));
            }
            default:
                throw new HttpError(HTTP_NOT_IMPLEMENTED, NOT_IN_A_BROWSER);
        }
    }

    private async libraryRoute(action: string | undefined, request: Request): Promise<Response> {
        const {library} = this;
        if (action === undefined && request.method === "GET") {
            for (const {stored, events} of [...this.projects.values()]) if (events.subscriberCount === 0) this.close(stored.id);
            return json(await library.library());
        }
        if (request.method !== "POST") throw new HttpError(HTTP_METHOD_NOT_ALLOWED, `${request.method} does not work on the projects`);
        if (action === LibraryAction.Import) return json(await library.import(new Uint8Array(await request.arrayBuffer())));
        const body = await jsonBody(request);
        switch (action) {
            case LibraryAction.Example:
                return json(await library.copyExample(textField(body, "name")));
            case LibraryAction.Copy:
                return json(await library.copy(textField(body, "id")));
            case LibraryAction.Rename: {
                const id = textField(body, "id");
                this.close(id);
                return json(await library.rename(id, textField(body, "name")));
            }
            case LibraryAction.Delete: {
                const id = textField(body, "id");
                this.close(id);
                await library.delete(id);
                return json({});
            }
            case LibraryAction.AllowCode: {
                const id = textField(body, "id");
                this.close(id);
                return json(await library.allowCode(id));
            }
            case LibraryAction.OpenFolder:
                return json(await library.openFolder(numberField(body, "folderId")));
            case LibraryAction.Export:
                return zipAnswer(await library.zipOf(textField(body, "id")));
            default:
                throw new HttpError(HTTP_NOT_FOUND, `no library route ${action}`);
        }
    }

    private requireChangeable({stored}: InPageProject): void {
        if (!stored.mayRun) throw new HttpError(HTTP_FORBIDDEN, LOOKED_AT_ONLY);
    }

    private async projectRoute(project: InPageProject, route: string, request: Request): Promise<Response> {
        const {files} = project;
        switch (route) {
            case "GET files":
                return json(files.list());
            case `GET ${PROJECT_EXPORT_ROUTE}`:
                return zipAnswer(await this.exported(project));
            case "POST mkdir": {
                this.requireChangeable(project);
                const path = textField(await jsonBody(request), "path");
                await this.lookBefore(project, [path]);
                await files.makeFolder(path);
                this.announce(project, {paths: [path]});
                return json({});
            }
            case "POST rename": {
                this.requireChangeable(project);
                const body = await jsonBody(request);
                if (!isMoveFilesRequest(body)) throw new HttpError(HTTP_BAD_REQUEST, MOVE_REQUEST_PROBLEM);
                await this.lookBefore(project, EVERYTHING);
                const result = await files.move(body);
                this.announce(project, {paths: [...body.moves.flatMap(({from, to}) => [from, to]), ...result.updated.map(({path}) => path)], moves: body.moves});
                return json(result);
            }
            case `POST ${PROJECT_FILE_USES_ROUTE}`:
                return json(await files.usesOf(pathsField(await jsonBody(request))));
            case "POST build":
                return json(await this.buildAsked(project, await jsonBody(request)));
            case `GET ${PROJECT_LATEST_BUILD_ROUTE}`:
                if (project.latestBuild === undefined) throw new HttpError(HTTP_NOT_FOUND, "this project has not been built yet");
                return json(project.latestBuild);
            case `GET ${PROJECT_WORKER_FILE}`:
                return new Response(project.latestCode, {headers: {"Content-Type": SCRIPT_CONTENT_TYPE}});
            case `POST ${PROJECT_GENERATE_ROUTE}`:
                return json(await this.generate(project));
            case `POST ${PROJECT_BLUEPRINT_REPORT_ROUTE}`: {
                const body = await jsonBody(request);
                if (!isBlueprintReportRequest(body) || !isBlueprintFile(body.path)) throw new HttpError(HTTP_BAD_REQUEST, "a blueprint report needs the path and the text of a blueprint");
                files.placeOf(body.path);
                return json((await this.options.toolchain()).blueprintReport(files.folder, body));
            }
            case `GET ${PROJECT_EDITOR_SETTINGS_ROUTE}`:
                return json(this.editorSettings(project));
            case `${EDITOR_SETTINGS_UPDATE_METHOD} ${PROJECT_EDITOR_SETTINGS_ROUTE}`:
                return json(await this.updateEditorSettings(project, await jsonBody(request)));
            case `POST ${PROJECT_ALLOW_CONTROLS_ROUTE}`:
                return json(NOTHING_HELD);
            case `POST ${PROJECT_PACKAGE_ROUTE}`: {
                const unavailable: PackageResult = {ok: false, output: [NOT_IN_A_BROWSER]};
                return json(unavailable);
            }
            case `POST ${PROJECT_TARGET_REPORT_ROUTE}`:
                throw new HttpError(HTTP_NOT_IMPLEMENTED, NOT_IN_A_BROWSER);
            default:
                throw new HttpError(HTTP_NOT_FOUND, `no project route ${route}`);
        }
    }

    private async fileRoute(project: InPageProject, request: Request, path: string): Promise<Response> {
        const {files} = project;
        switch (request.method) {
            case "GET": {
                const contents = await files.read(path);
                return new Response(contents, {headers: {[ETAG_HEADER]: entityTagOf(await projectFileVersionOf(contents))}});
            }
            case "PUT": {
                this.requireChangeable(project);
                const contents = new Uint8Array(await request.arrayBuffer()), expected = expectedVersionOf(request);
                await this.requireSeen(project, path, expected);
                await files.write(path, contents, expected);
                this.announce(project, {paths: [path]});
                return json({}, HTTP_OK, {[ETAG_HEADER]: entityTagOf(await projectFileVersionOf(contents))});
            }
            case "DELETE": {
                this.requireChangeable(project);
                const expected = expectedVersionOf(request);
                await this.requireSeen(project, path, expected);
                this.announce(project, {paths: await files.remove(path, expected)});
                return json({});
            }
            default:
                throw new HttpError(HTTP_METHOD_NOT_ALLOWED, `${request.method} does not work on a file`);
        }
    }

    private async open(id: string): Promise<OpenProjectResult> {
        const project = this.projects.get(id) ?? await this.opened(await this.library.projectOrNone(id) ?? await this.library.copyExample(id));
        return {id: project.stored.id, path: project.stored.id, validation: this.validation(project), ...project.stored.mayRun ? {} : {withoutCode: true}};
    }

    private async opened(stored: LibraryProject): Promise<InPageProject> {
        const {id} = stored, handle = await this.library.folderOf(stored), folderOrNone = handle === undefined ? undefined : openFolderOf(handle);
        await this.library.hold(id);
        const files = new InPageProjectFiles(this.options.fileSystem, join(MEMORY_PROJECTS_FOLDER, id), this.nowMs, {
            keep: async changes => {
                if (folderOrNone === undefined) project.stored = await this.library.keep(project.stored, changes);
                else await this.keepInFolder(project, folderOrNone, changes);
            },
            bytesElsewhere: async path => await folderOrNone!.contents.bytesOf(path).catch((error: unknown) => {
                throw new HttpError(HTTP_INTERNAL_ERROR, folderProblemText(error, folderOrNone!.contents.name));
            }),
        });
        const events = new ServerSentEventChannel({onLastUnsubscribed: () => setTimeout(() => {
            if (events.subscriberCount === 0 && this.projects.get(id) === project) this.close(id);
        }, CLOSED_AFTER_SILENCE_MS)});
        const project: InPageProject = {stored, files, events, folderOrNone, gameTarget: undefined, latestBuild: undefined, latestCode: "", rebuildWaits: false, lastBuildFailed: false};
        try {
            files.mount(folderOrNone === undefined ? await this.library.entries(id) : await this.entriesIn(folderOrNone));
            if (handle !== undefined && folderOrNone !== undefined) {
                await this.noteFolder(project);
                folderOrNone.watchOrNone = await FolderWatch.start(handle, this.options.folderWatch, paths => this.changedOnDisk(project, folderOrNone, paths));
            }
        } catch (error) {
            files.unmount();
            this.library.release(id);
            throw error;
        }
        this.projects.set(id, project);
        return project;
    }

    private async entriesIn({contents}: OpenFolder): Promise<ShownChanges["written"]> {
        try {
            return (await contents.look()).written;
        } catch (error) {
            throw new HttpError(HTTP_CONFLICT, folderProblemText(error, contents.name));
        }
    }

    private async noteFolder(project: InPageProject): Promise<void> {
        const manifest = project.files.textOrNone(PROJECT_MANIFEST_FILE);
        project.stored = await this.library.noteFolder(project.stored, manifest === undefined ? undefined : new TextEncoder().encode(manifest)).catch((error: unknown) => {
            console.warn(`the list of projects could not be updated: ${errorText(error)}`);
            return project.stored;
        });
    }

    private async keepInFolder(project: InPageProject, {contents}: OpenFolder, changes: EntryChanges): Promise<void> {
        try {
            await contents.keep(changes);
        } catch (error) {
            await this.showAsOnDisk(project, contents, [...changes.removed, ...changes.written.map(({path}) => path)]);
            if (error instanceof FolderFileChangedError) throw new ProjectFileConflictError(error.path, await project.files.versionOrNull(error.path));
            throw new HttpError(HTTP_INTERNAL_ERROR, folderProblemText(error, contents.name));
        }
        const manifest = changes.written.find(({path}) => path === PROJECT_MANIFEST_FILE)?.bytesOrNullForFolder;
        project.stored = await this.library.noteFolder(project.stored, manifest).catch(() => project.stored);
    }

    private async showAsOnDisk(project: InPageProject, contents: FolderProject, touched: readonly string[]): Promise<void> {
        try {
            await this.look(project, EVERYTHING);
        } catch (error) {
            console.warn(`${contents.name} could not be looked at: ${errorText(error)}`);
        }
        project.files.mount(contents.entries());
        this.announce(project, {paths: [...new Set(touched)].sort()});
    }

    private changedOnDisk(project: InPageProject, folder: OpenFolder, pathsOrUndefinedIfUnknown: readonly string[] | undefined): void {
        if (folder.closed) return;
        if (pathsOrUndefinedIfUnknown === undefined) folder.changedPathsOrAll = undefined;
        else if (!folder.lookWaits) folder.changedPathsOrAll = new Set(pathsOrUndefinedIfUnknown);
        else for (const path of pathsOrUndefinedIfUnknown) folder.changedPathsOrAll?.add(path);
        if (folder.lookWaits) return;
        folder.lookWaits = true;
        setTimeout(() => void this.inTurn(async () => {
            const paths = folder.changedPathsOrAll;
            folder.lookWaits = false;
            if (!folder.closed) await this.look(project, paths === undefined ? EVERYTHING : [...paths]);
        }).catch((error: unknown) => console.warn(`${folder.contents.name} could not be looked at: ${errorText(error)}`)), this.options.lookAfterMs ?? LOOK_AFTER_MS);
    }

    private async look(project: InPageProject, pathsOrUndefinedForAll: readonly string[] | undefined): Promise<readonly string[]> {
        const folder = project.folderOrNone;
        if (folder === undefined) return [];
        const changes = await folder.contents.look(pathsOrUndefinedForAll);
        project.files.show(changes);
        const paths = [...new Set([...changes.removed, ...changes.written.map(({path}) => path)])].filter(path => path.split("/")[0] !== EDITOR_FILES).sort();
        if (paths.length === 0) return paths;
        if (paths.includes(PROJECT_MANIFEST_FILE)) await this.noteFolder(project);
        this.announce(project, {paths});
        return paths;
    }

    private async lookBefore(project: InPageProject, pathsOrUndefinedForAll: readonly string[] | undefined): Promise<readonly string[]> {
        const folder = project.folderOrNone;
        if (folder === undefined) return [];
        try {
            return await this.look(project, folder.watchOrNone?.seesChanges === true ? pathsOrUndefinedForAll : EVERYTHING);
        } catch (error) {
            throw new HttpError(HTTP_INTERNAL_ERROR, folderProblemText(error, folder.contents.name));
        }
    }

    private async requireSeen(project: InPageProject, path: string, expectedVersion: ProjectFileVersion | undefined): Promise<void> {
        project.files.placeOf(path);
        const unseen = (await this.lookBefore(project, [path])).find(changed => changed === path || changed.startsWith(`${path}/`));
        if (unseen !== undefined && expectedVersion === undefined) throw new ProjectFileConflictError(unseen, await project.files.versionOrNull(unseen));
    }

    private async exported(project: InPageProject): Promise<Uint8Array<ArrayBuffer>> {
        const {files, stored} = project;
        if (project.folderOrNone === undefined) return await this.library.zipOf(stored.id);
        await this.lookBefore(project, EVERYTHING);
        const listed = files.list().filter(({kind, path}) => kind === "file" && !isLeftOutOfProjectZips(path));
        return await this.library.zipped(stored, await Promise.all(listed.map(async ({path, mtimeMs}) => ({path, bytes: await files.read(path), modifiedMs: mtimeMs}))));
    }

    private async generate(project: InPageProject): Promise<GenerateProjectReport> {
        const report = (await this.options.toolchain()).generate(project.files.folder);
        return report.ok ? {...report, warnings: [...report.warnings, ...await this.keepGenerated(project)]} : report;
    }

    private async keepGenerated({folderOrNone, files, stored}: InPageProject): Promise<readonly string[]> {
        if (folderOrNone === undefined || !stored.mayRun) return [];
        try {
            await folderOrNone.contents.keepGenerated(GENERATED_FOLDER, files.entriesIn(GENERATED_FOLDER));
            return [];
        } catch (error) {
            return [`${GENERATED_FOLDER}/ on your disk is not up to date: ${folderProblemText(error, folderOrNone.contents.name)}`];
        }
    }

    private close(id: string): void {
        const project = this.projects.get(id);
        if (project === undefined) return;
        this.projects.delete(id);
        project.events.close();
        if (project.folderOrNone !== undefined) {
            project.folderOrNone.closed = true;
            project.folderOrNone.watchOrNone?.close();
        }
        project.files.unmount();
        this.library.release(id);
    }

    private validation({files}: InPageProject): ProjectManifestValidation {
        return validateProjectManifest(files.textOrNone(PROJECT_MANIFEST_FILE), path => files.textOrNone(path) !== undefined);
    }

    private async buildAsked(project: InPageProject, {gameTarget}: JsonBody): Promise<BuildProjectResult> {
        if (gameTarget !== undefined && !isGameTarget(gameTarget)) throw new HttpError(HTTP_BAD_REQUEST, "the request names no game target the editor knows");
        if (gameTarget !== undefined) project.gameTarget = gameTarget;
        const former = project.latestBuild?.workerUrl, built = await this.build(project);
        if (isBuildSuccess(built) && built.workerUrl !== former) project.events.send(PROJECT_EVENT_REBUILT, built);
        return built;
    }

    private async build(project: InPageProject): Promise<BuildProjectResult> {
        const validation = this.validation(project);
        if (!validation.ok) return {errors: validation.problems};
        const gameTarget = project.gameTarget ??= this.editorSettings(project).gameTarget ?? DEFAULT_GAME_TARGET;
        const toolchain = await this.options.toolchain(), {folder} = project.files;
        const built = project.stored.mayRun ? toolchain.build(folder, gameTarget) : toolchain.buildWithoutCode(folder, gameTarget);
        const unkept = await this.keepGenerated(project);
        if (!built.ok) return {errors: built.errors};
        const {code, typeDiagnostics} = built, warnings = [...built.warnings, ...unkept];
        const version = await projectFileVersionOf(code);
        project.latestCode = code;
        return project.latestBuild = {workerUrl: `${PROJECT_API_PREFIX}${encodeURIComponent(project.stored.id)}/${PROJECT_WORKER_FILE}?v=${version}`, gameTarget, warnings, typeDiagnostics};
    }

    private announce(project: InPageProject, change: FilesChangedEvent): void {
        project.events.send(PROJECT_EVENT_FILES_CHANGED, change);
        const mayChangeCode = change.paths.some(path => (isBuildInput(path) || isProjectDataDocument(path)) && !FOLDERS_BUILT_INTO.some(folder => path.startsWith(folder)));
        if (project.latestBuild === undefined || project.rebuildWaits || !mayChangeCode) return;
        project.rebuildWaits = true;
        void this.inTurn(() => this.rebuild(project));
    }

    private async rebuild(project: InPageProject): Promise<void> {
        project.rebuildWaits = false;
        const former = project.latestBuild, failedBefore = project.lastBuildFailed;
        const built = await this.build(project).catch((error: unknown): BuildProjectResult => ({errors: [errorText(error)]}));
        project.lastBuildFailed = !isBuildSuccess(built);
        if (!isBuildSuccess(built)) project.events.send(PROJECT_EVENT_BUILD_FAILED, {errors: built.errors});
        else if (failedBefore || JSON.stringify(built) !== JSON.stringify(former)) project.events.send(PROJECT_EVENT_REBUILT, built);
    }

    private editorSettings({files}: InPageProject): EditorSettings {
        return parseEditorSettings(files.textOrNone(EDITOR_SETTINGS_FILE));
    }

    private async updateEditorSettings(project: InPageProject, changes: JsonBody): Promise<EditorSettings> {
        await this.lookBefore(project, [EDITOR_SETTINGS_FILE]);
        const merged = editorSettingsOf({...this.editorSettings(project), ...changes});
        if (!project.stored.mayRun) return merged;
        await project.files.write(EDITOR_SETTINGS_FILE, new TextEncoder().encode(JSON.stringify(merged, null, SETTINGS_INDENT)), undefined);
        return merged;
    }

    private inTurn<Result>(work: () => Promise<Result>): Promise<Result> {
        const run = this.chain.then(work);
        this.chain = run.catch(() => undefined);
        return run;
    }
}

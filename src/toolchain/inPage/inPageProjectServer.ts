import {join} from "path";
import {HttpError} from "../../editor/desktop/httpError";
import {isBuildInput} from "../../editor/desktop/projectBuildInputs";
import {isBlueprintReportRequest, PROJECT_BLUEPRINT_REPORT_ROUTE} from "../../editor/project/blueprintReportApi";
import {DEFAULT_GAME_TARGET, EDITOR_SETTINGS_FILE, editorSettingsOf, isGameTarget, parseEditorSettings} from "../../editor/project/editorSettings";
import type {EditorSettings, GameTarget} from "../../editor/project/editorSettings";
import type {AllowControlsResult} from "../../editor/project/heldControls";
import {PROJECT_ALLOW_CONTROLS_ROUTE} from "../../editor/project/heldControls";
import type {ExampleProject} from "../../editor/project/inPageProjects";
import {isMoveFilesRequest, MOVE_REQUEST_PROBLEM, UsesChangedError} from "../../editor/project/projectFileMoves";
import {entityTagOf, ETAG_HEADER, IF_MATCH_HEADER, ProjectFileConflictError, projectFileVersionOf, versionOfEntityTag} from "../../editor/project/projectFileVersions";
import type {ProjectFileConflictBody, ProjectFileVersion} from "../../editor/project/projectFileVersions";
import {
    EDITOR_SETTINGS_UPDATE_METHOD,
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
import type {BuildProjectResult, BuiltProject, FilesChangedEvent, OpenProjectResult, PackageResult, ProjectCapabilities} from "../../editor/project/projectServerApi";
import {isBlueprintFile} from "../../engine/blueprints/blueprintFile";
import {errorText} from "../../engine/debugging/errorText";
import {isProjectDataDocument, PROJECT_MANIFEST_FILE, validateProjectManifest} from "../../engine/project/projectManifest";
import type {ProjectManifestValidation} from "../../engine/project/projectManifest";
import {ServerSentEventChannel} from "../../hosts/desktop/serverSentEvents";
import type {MemoryFileSystem} from "../files/memoryFileSystem";
import {InPageProjectFiles} from "./inPageProjectFiles";
import type {InPageToolchain} from "./inPageToolchain";
import {MEMORY_PROJECTS_FOLDER} from "./memoryProjectsFolder";

export type ExampleFiles = Readonly<Record<string, Uint8Array>>;

export interface InPageProjectServerOptions {
    readonly fileSystem: MemoryFileSystem;
    readonly examples: readonly ExampleProject[];
    readonly readExample: (name: string) => Promise<ExampleFiles>;
    readonly toolchain: () => Promise<InPageToolchain>;
    readonly nowMs?: () => number;
}

interface InPageProject {
    readonly id: string;
    readonly files: InPageProjectFiles;
    readonly events: ServerSentEventChannel;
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
const SCRIPT_CONTENT_TYPE = "text/javascript";
const CAPABILITIES: ProjectCapabilities = {build: true, pickFolder: false, browse: false, showInFolder: false};
const NOTHING_HELD: AllowControlsResult = {heldOrNull: null};

export const NOT_IN_A_BROWSER = "The editor on a website cannot do this yet; the editor you run on your own computer can.";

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

function pathsField({paths}: JsonBody): readonly string[] {
    if (!Array.isArray(paths) || !paths.every(path => typeof path === "string")) throw new HttpError(HTTP_BAD_REQUEST, "the request needs \"paths\", a list of project paths");
    return paths;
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
    private chain: Promise<unknown> = Promise.resolve();

    public constructor(private readonly options: InPageProjectServerOptions) {
        this.nowMs = options.nowMs ?? Date.now;
    }

    public handle(request: Request): Promise<Response> {
        return this.route(request).catch(failure);
    }

    private async route(request: Request): Promise<Response> {
        const {pathname} = new URL(request.url);
        if (!pathname.startsWith(PROJECT_API_PREFIX)) throw new HttpError(HTTP_NOT_FOUND, `${pathname} is not a project address`);
        const [head, action, ...rest] = pathname.slice(PROJECT_API_PREFIX.length).split("/"), {method} = request;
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
                return json(await this.open(textField(await jsonBody(request), "path")));
            default:
                throw new HttpError(HTTP_NOT_IMPLEMENTED, NOT_IN_A_BROWSER);
        }
    }

    private async projectRoute(project: InPageProject, route: string, request: Request): Promise<Response> {
        const {files} = project;
        switch (route) {
            case "GET files":
                return json(files.list());
            case "POST mkdir": {
                const path = textField(await jsonBody(request), "path");
                files.makeFolder(path);
                this.announce(project, {paths: [path]});
                return json({});
            }
            case "POST rename": {
                const body = await jsonBody(request);
                if (!isMoveFilesRequest(body)) throw new HttpError(HTTP_BAD_REQUEST, MOVE_REQUEST_PROBLEM);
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
                return json((await this.options.toolchain()).generate(files.folder));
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
                const contents = files.read(path);
                return new Response(contents, {headers: {[ETAG_HEADER]: entityTagOf(await projectFileVersionOf(contents))}});
            }
            case "PUT": {
                const contents = new Uint8Array(await request.arrayBuffer());
                await files.write(path, contents, expectedVersionOf(request));
                this.announce(project, {paths: [path]});
                return json({}, HTTP_OK, {[ETAG_HEADER]: entityTagOf(await projectFileVersionOf(contents))});
            }
            case "DELETE":
                this.announce(project, {paths: await files.remove(path, expectedVersionOf(request))});
                return json({});
            default:
                throw new HttpError(HTTP_METHOD_NOT_ALLOWED, `${request.method} does not work on a file`);
        }
    }

    private async open(name: string): Promise<OpenProjectResult> {
        const project = this.projects.get(name) ?? await this.openExample(name);
        return {id: project.id, path: name, validation: this.validation(project)};
    }

    private async openExample(name: string): Promise<InPageProject> {
        const {examples, fileSystem, readExample} = this.options;
        if (!examples.some(example => example.name === name)) throw new HttpError(HTTP_NOT_FOUND, `${name} is not one of the examples: ${examples.map(example => example.name).join(", ")}`);
        const files = new InPageProjectFiles(fileSystem, join(MEMORY_PROJECTS_FOLDER, name), this.nowMs);
        const project: InPageProject = {id: name, files, events: new ServerSentEventChannel(), gameTarget: undefined, latestBuild: undefined, latestCode: "", rebuildWaits: false, lastBuildFailed: false};
        for (const [path, contents] of Object.entries(await readExample(name))) await files.write(path, contents, undefined);
        this.projects.set(name, project);
        return project;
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
        const built = (await this.options.toolchain()).build(project.files.folder, gameTarget);
        if (!built.ok) return {errors: built.errors};
        const {code, warnings, typeDiagnostics} = built;
        const version = await projectFileVersionOf(code);
        project.latestCode = code;
        return project.latestBuild = {workerUrl: `${PROJECT_API_PREFIX}${encodeURIComponent(project.id)}/${PROJECT_WORKER_FILE}?v=${version}`, gameTarget, warnings, typeDiagnostics};
    }

    private announce(project: InPageProject, change: FilesChangedEvent): void {
        project.events.send(PROJECT_EVENT_FILES_CHANGED, change);
        const mayChangeCode = change.paths.some(path => isBuildInput(path) || isProjectDataDocument(path));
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
        const merged = editorSettingsOf({...this.editorSettings(project), ...changes});
        await project.files.write(EDITOR_SETTINGS_FILE, new TextEncoder().encode(JSON.stringify(merged, null, SETTINGS_INDENT)), undefined);
        return merged;
    }

    private inTurn<Result>(work: () => Promise<Result>): Promise<Result> {
        const run = this.chain.then(work);
        this.chain = run.catch(() => undefined);
        return run;
    }
}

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
import type {BuildProjectResult, BuiltProject, FilesChangedEvent, OpenProjectResult, PackageResult, ProjectCapabilities} from "../../editor/project/projectServerApi";
import {isWebsiteStep, PROJECT_WEBSITE_ROUTE, WebsiteStep} from "../../editor/project/websiteExportApi";
import type {WebsiteStepResult} from "../../editor/project/websiteExportApi";
import {LibraryAction, PROJECT_EXPORT_ROUTE, PROJECT_LIBRARY_ROUTE} from "../../editor/project/projectLibraryApi";
import type {LibraryProject} from "../../editor/project/projectLibraryApi";
import {isNewProjectTemplate} from "../../editor/project/newProjectTemplates";
import {isBlueprintFile} from "../../engine/blueprints/blueprintFile";
import {errorText} from "../../engine/debugging/errorText";
import {isProjectDataDocument, PROJECT_MANIFEST_FILE, validateProjectManifest} from "../../engine/project/projectManifest";
import type {ProjectManifestValidation} from "../../engine/project/projectManifest";
import {ServerSentEventChannel} from "../../hosts/desktop/serverSentEvents";
import type {MemoryFileSystem} from "../files/memoryFileSystem";
import {CliError} from "../cliArguments";
import type {EngineParts} from "./engineParts";
import {InPageProjectFiles} from "./inPageProjectFiles";
import {websiteErrorLines} from "./inPageToolchain";
import type {InPageToolchain} from "./inPageToolchain";
import type {AssetLister, WebsiteExport} from "./websiteExport";
import {MEMORY_PROJECTS_FOLDER} from "./memoryProjectsFolder";
import {ProjectLibraryKeeper} from "./projectLibraryKeeper";
import type {ProjectLibraryOptions} from "./projectLibraryKeeper";

export interface InPageProjectServerOptions extends Omit<ProjectLibraryOptions, "nowMs"> {
    readonly fileSystem: MemoryFileSystem;
    readonly toolchain: () => Promise<InPageToolchain>;
    readonly websiteEngine: () => Promise<EngineParts>;
    readonly listAssets: AssetLister;
    readonly nowMs?: () => number;
}

interface InPageProject {
    stored: LibraryProject;
    readonly files: InPageProjectFiles;
    readonly events: ServerSentEventChannel;
    gameTarget: GameTarget | undefined;
    latestBuild: BuiltProject | undefined;
    latestCode: string;
    rebuildWaits: boolean;
    lastBuildFailed: boolean;
    website: WebsiteExport | undefined;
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
const CLOSED_AFTER_SILENCE_MS = 5000;
const ZIP_CONTENT_TYPE = "application/zip";
const SCRIPT_CONTENT_TYPE = "text/javascript";
const CAPABILITIES: ProjectCapabilities = {build: true, pickFolder: false, browse: false, showInFolder: false, exportsWebsites: true};
const NOTHING_HELD: AllowControlsResult = {heldOrNull: null};

export const NOT_IN_A_BROWSER = "The editor on a website cannot do this yet; the editor you run on your own computer can.";

export const LOOKED_AT_ONLY = "This project is shown without running its code, so it cannot be changed. Run its code first: File > Run This Project's Code.";

function letOthersWork(): Promise<void> {
    return new Promise(done => setTimeout(done));
}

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
        if (action === PROJECT_WEBSITE_ROUTE) return await this.websiteRoute(project, request);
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
                return zipAnswer(await this.library.zipOf(project.stored.id));
            case "POST mkdir": {
                this.requireChangeable(project);
                const path = textField(await jsonBody(request), "path");
                await files.makeFolder(path);
                this.announce(project, {paths: [path]});
                return json({});
            }
            case "POST rename": {
                this.requireChangeable(project);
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

    private async websiteRoute(project: InPageProject, request: Request): Promise<Response> {
        this.requireChangeable(project);
        if (request.method === "GET") {
            const website = this.startedWebsite(project);
            project.website = undefined;
            return zipAnswer(await website.zip());
        }
        const {step} = await jsonBody(request);
        if (!isWebsiteStep(step)) throw new HttpError(HTTP_BAD_REQUEST, "the request names no step of making a website");
        return json(await this.websiteStep(project, step));
    }

    private async websiteStep(project: InPageProject, step: WebsiteStep): Promise<WebsiteStepResult> {
        try {
            if (step === WebsiteStep.Code) {
                const website = project.website = await this.newWebsite(project);
                await website.addCode();
            } else await this.startedWebsite(project).addFiles();
            return {errors: [], warnings: project.website?.warnings ?? []};
        } catch (error) {
            project.website = undefined;
            return {errors: websiteErrorLines(error, project.files.folder), warnings: []};
        }
    }

    private async newWebsite(project: InPageProject): Promise<WebsiteExport> {
        const {toolchain, websiteEngine, listAssets} = this.options, [builder, engine] = await Promise.all([toolchain(), websiteEngine()]);
        return await this.inTurn(async () => {
            const validation = this.validation(project);
            if (!validation.ok) throw new CliError(`${PROJECT_MANIFEST_FILE} has problems:`, validation.problems);
            return builder.websiteOf(project.files.folder, {engine, listAssets, nowMs: this.nowMs, letOthersWork});
        });
    }

    private startedWebsite({website}: InPageProject): WebsiteExport {
        if (website === undefined) throw new HttpError(HTTP_CONFLICT, "no website is being made of this project");
        return website;
    }

    private async fileRoute(project: InPageProject, request: Request, path: string): Promise<Response> {
        const {files} = project;
        switch (request.method) {
            case "GET": {
                const contents = files.read(path);
                return new Response(contents, {headers: {[ETAG_HEADER]: entityTagOf(await projectFileVersionOf(contents))}});
            }
            case "PUT": {
                this.requireChangeable(project);
                const contents = new Uint8Array(await request.arrayBuffer());
                await files.write(path, contents, expectedVersionOf(request));
                this.announce(project, {paths: [path]});
                return json({}, HTTP_OK, {[ETAG_HEADER]: entityTagOf(await projectFileVersionOf(contents))});
            }
            case "DELETE":
                this.requireChangeable(project);
                this.announce(project, {paths: await files.remove(path, expectedVersionOf(request))});
                return json({});
            default:
                throw new HttpError(HTTP_METHOD_NOT_ALLOWED, `${request.method} does not work on a file`);
        }
    }

    private async open(id: string): Promise<OpenProjectResult> {
        const project = this.projects.get(id) ?? await this.opened(await this.library.projectOrNone(id) ?? await this.library.copyExample(id));
        return {id: project.stored.id, path: project.stored.id, validation: this.validation(project), ...project.stored.mayRun ? {} : {withoutCode: true}};
    }

    private async opened(stored: LibraryProject): Promise<InPageProject> {
        const {id} = stored;
        await this.library.hold(id);
        const files = new InPageProjectFiles(this.options.fileSystem, join(MEMORY_PROJECTS_FOLDER, id), this.nowMs, async changes => {
            project.stored = await this.library.keep(project.stored, changes);
        });
        const events = new ServerSentEventChannel({onLastUnsubscribed: () => setTimeout(() => {
            if (events.subscriberCount === 0 && this.projects.get(id) === project) this.close(id);
        }, CLOSED_AFTER_SILENCE_MS)});
        const project: InPageProject = {stored, files, events, gameTarget: undefined, latestBuild: undefined, latestCode: "", rebuildWaits: false, lastBuildFailed: false, website: undefined};
        files.mount(await this.library.entries(id));
        this.projects.set(id, project);
        return project;
    }

    private close(id: string): void {
        const project = this.projects.get(id);
        if (project === undefined) return;
        this.projects.delete(id);
        project.events.close();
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
        if (!built.ok) return {errors: built.errors};
        const {code, warnings, typeDiagnostics} = built;
        const version = await projectFileVersionOf(code);
        project.latestCode = code;
        return project.latestBuild = {workerUrl: `${PROJECT_API_PREFIX}${encodeURIComponent(project.stored.id)}/${PROJECT_WORKER_FILE}?v=${version}`, gameTarget, warnings, typeDiagnostics};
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

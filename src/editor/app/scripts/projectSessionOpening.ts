import type {World} from "@jsengine/engine/core";
import {hostFilesOf} from "@jsengine/engine/hostFiles";
import {HostCommands} from "@jsengine/engine/hostCommands";
import {optionalFeature} from "@jsengine/engine/platform";
import {LaunchParameters} from "@jsengine/engine/project";
import {activeRenderBackend} from "@jsengine/engine/rendering";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import {saveDataOf} from "@jsengine/engine/saveData";
import {launchedInsideAnEditor, nestingRefusalOf, projectWorldQueryOf} from "../../model/editorNesting";
import type {LaunchParameterLookup} from "../../model/editorNesting";
import type {EditorNoticeLevel} from "../../model/editorSession";
import {loadedFieldDrawers} from "../../model/fieldDrawerExtensions";
import {NO_PROJECT_CREATION} from "../../model/newProjectForm";
import type {NewProjectRequest} from "../../model/newProjectForm";
import type {FolderSource} from "../../model/folderPicking";
import {pairAgainOrProblem, pairedConnection} from "../../model/projectServerPairing";
import type {ProjectOpener, ProjectOpening, ProjectServerProbe} from "../../model/projectStart";
import {answersProjects, inPageProjectsOrNone} from "../../model/inPageProjectWorldHost";
import type {InPageProjects} from "../../model/inPageProjectWorldHost";
import {LibraryLeftovers} from "../../model/libraryLeftovers";
import {agreedToCode, ProjectLibraryModel} from "../../model/projectLibraryModel";
import {NO_GAMES_OPENED_TEXT} from "../../model/gameIsolation";
import {DRAWN_WITHOUT_WEBGPU} from "../../model/projectLibraryTexts";
import {providedProjectWorldHost} from "../../model/providedProjectWorldHost";
import {editorKeyValueStorage} from "../../model/recentProjects";
import {relayedProjectWorldHost} from "../../model/relayedProjectWorldHost";
import {wakingProjectWorldHost} from "../../model/wakingProjectWorldHost";
import {ProjectWorldSession} from "../../model/projectWorldSession";
import type {ProjectWorldHost} from "../../model/projectWorldSession";
import {BundleStackMapper} from "../../model/stackMapper";
import type {CollabRole} from "../../project/collabProtocol";
import {ProjectLibraryClient} from "../../project/projectLibraryClient";
import {ProjectServerAccess} from "../../project/projectServerAccess";
import {browserFetch, ProjectServerClient} from "../../project/projectServerClient";
import type {FetchRelayPort} from "../../project/relayedFetch";
import type {EditorAppProject} from "./editorAppProject";
import {EditorAppFieldDrawers} from "./fieldDrawers";
import {launchedOwnerRights} from "./launchedOwnerRights";
import {NO_PROJECT_WORLD_HOST_STATUS, NO_RENDER_BACKEND_STATUS} from "./projectStatus";
import {shareEditorModules} from "./sharedEditorModules";
import {errorText} from "@jsengine/engine/debugging";

const MODULE_WORKER: WorkerOptions = {type: "module"};
const LOCAL_SERVER: ProjectServerProbe = {kind: "local"};
const IS_IN_LIBRARY = true;
const NOT_OPENED = "";
const HIDDEN_PAGE = "hidden";
const BACKEND_PARAMETER = "backend";
const FALLBACK_BACKEND: RenderBackendKind = "pixels";

interface PageScope {
    readonly document?: {readonly visibilityState: string};
}

const PHONE_BROWSER = /Mobi|Android|iPhone|iPad/;

let launcherRelayedHost: ProjectWorldHost | undefined;
let inPageProjects: InPageProjects | undefined;
let findingInPageProjects: Promise<InPageProjects | undefined> | undefined;

function hasPageLocation(): boolean {
    return typeof location !== "undefined";
}

function pageProjectWorldHostOrNone(): ProjectWorldHost | undefined {
    return optionalFeature("dom", () => hasPageLocation() ? {
        fetch: browserFetch(),
        spawnWorker: (url: string) => new Worker(url, MODULE_WORKER),
        createCanvas: (widthPx: number, heightPx: number) => new OffscreenCanvas(widthPx, heightPx),
        stackMapper: new BundleStackMapper(location.href),
        serverOrigin: location.origin,
        isShown: pageIsShown,
    } : undefined);
}

function isPhone(): boolean {
    return optionalFeature("dom", () => PHONE_BROWSER.test(navigator.userAgent)) === true;
}

function pageIsShown(): boolean {
    return (globalThis as PageScope).document?.visibilityState !== HIDDEN_PAGE;
}

function workerScopeOrNone(): FetchRelayPort | undefined {
    const scope = globalThis as Partial<FetchRelayPort>;
    return typeof scope.postMessage === "function" && typeof scope.addEventListener === "function" ? scope as FetchRelayPort : undefined;
}

function launcherRelayedHostOrNone(parametersOrNone: LaunchParameterLookup | undefined): ProjectWorldHost | undefined {
    if (!launchedInsideAnEditor(parametersOrNone)) return undefined;
    return optionalFeature("dom", () => {
        const scope = workerScopeOrNone();
        if (scope === undefined) return undefined;
        return launcherRelayedHost ??= relayedProjectWorldHost(scope, (scriptUrl: string) => new Worker(scriptUrl, MODULE_WORKER));
    });
}

async function foundInPageProjects(host: ProjectWorldHost): Promise<InPageProjects | undefined> {
    if (await answersProjects(host)) return undefined;
    return await optionalFeature("dom", () => inPageProjectsOrNone(host, {
        baseUrl: location.href,
        fetchPageFile: browserFetch(),
        spawnScript: url => new Worker(url, MODULE_WORKER),
    }));
}

async function pageHostWithProjectsOrNone(): Promise<ProjectWorldHost | undefined> {
    const host = pageProjectWorldHostOrNone();
    if (host === undefined || inPageProjects !== undefined) return inPageProjects?.host;
    findingInPageProjects ??= foundInPageProjects(host).finally(() => findingInPageProjects = undefined);
    inPageProjects = await findingInPageProjects;
    return inPageProjects?.host ?? host;
}

async function projectWorldHostOrNone(world: World, parametersOrNone: LaunchParameterLookup | undefined): Promise<ProjectWorldHost | undefined> {
    const host = providedProjectWorldHost() ?? await pageHostWithProjectsOrNone() ?? launcherRelayedHostOrNone(parametersOrNone);
    if (host === undefined) return undefined;
    const ownerRights = host.ownerRights ?? launchedOwnerRights(world);
    return {...wakingProjectWorldHost(host, () => world.wake()), ownerRights, openHostCommandScope: () => world.resources.getOrCreate(HostCommands).openScope()};
}

export function failingProjectOpener(problem: string): ProjectOpener {
    return {open: () => Promise.resolve({kind: "failed", problem})};
}

interface ProjectSessionLaunch {
    readonly projectPath: string;
    readonly backend: RenderBackendKind;
    readonly launchQuery: string;
    readonly fieldDrawers: EditorAppFieldDrawers;
}

type PairingNeeded = Extract<ProjectOpening, {readonly kind: "needsPairing"}>;

interface AuthorizedHost {
    readonly host: ProjectWorldHost;
    readonly sharedOriginOrNone: string | undefined;
}

function serverAccessOf(project: EditorAppProject, host: ProjectWorldHost): ProjectServerAccess | undefined {
    return host.serverOrigin === undefined ? undefined : new ProjectServerAccess(host.fetch, host.serverOrigin, editorKeyValueStorage(project.storage));
}

async function authorizedHost(project: EditorAppProject, host: ProjectWorldHost, pairingCodeOrNone: string | undefined): Promise<AuthorizedHost | PairingNeeded> {
    const access = serverAccessOf(project, host);
    if (access === undefined) return {host, sharedOriginOrNone: undefined};
    const connection = await pairedConnection(access, pairingCodeOrNone);
    if (connection.kind === "needsPairing") return {kind: "needsPairing", problem: connection.problem};
    const shared = connection.kind === "connected" && connection.client.sharedProjectOnly;
    const spawnWorker = (url: string) => host.spawnWorker(access.authorizedUrl(url));
    const authorizeUrl = (url: string) => access.authorizedUrl(url);
    const pairAgain = (code: string, role: CollabRole) => pairAgainOrProblem(access, code, role);
    return {host: {...host, fetch: access.fetch, spawnWorker, authorizeUrl, pairAgain}, sharedOriginOrNone: shared ? access.origin : undefined};
}

function drawingNoteOrNone(world: World): string | undefined {
    const asked = world.resources.tryGet(LaunchParameters)?.get(BACKEND_PARAMETER);
    return activeRenderBackend(world) === FALLBACK_BACKEND && asked !== FALLBACK_BACKEND ? DRAWN_WITHOUT_WEBGPU : undefined;
}

function libraryOf(world: World, project: EditorAppProject, {examples, gamesProblemOrNone}: InPageProjects, {fetch}: ProjectWorldHost): ProjectLibraryModel {
    return new ProjectLibraryModel({client: new ProjectLibraryClient(fetch), examples, gamesProblemOrNone, drawingNoteOrNone: drawingNoteOrNone(world), onPhone: isPhone(), files: hostFilesOf(world), prompts: project.prompts, leftovers: new LibraryLeftovers(saveDataOf(world), project.storage)});
}

async function refusalToOpen(project: EditorAppProject, {gamesProblemOrNone}: InPageProjects, {fetch}: ProjectWorldHost, projectId: string): Promise<string | undefined> {
    if (gamesProblemOrNone !== undefined) return NO_GAMES_OPENED_TEXT;
    const client = new ProjectLibraryClient(fetch), stored = (await client.library()).projects.find(each => each.id === projectId);
    if (stored === undefined || stored.mayRun) return undefined;
    const answer = await agreedToCode(project.prompts);
    if (answer === "run") await client.allowCode(projectId);
    return answer === undefined ? NOT_OPENED : undefined;
}

async function probedServer(world: World, project: EditorAppProject, host: ProjectWorldHost): Promise<ProjectServerProbe> {
    if (inPageProjects !== undefined) return {kind: "inPage", library: libraryOf(world, project, inPageProjects, host)};
    const access = serverAccessOf(project, host);
    const connection = await ProjectServerClient.connection(access?.fetch ?? host.fetch);
    if (access !== undefined && (connection.kind === "unpaired" || (connection.kind === "connected" && connection.client.sharedProjectOnly))) return {kind: "shared", label: access.origin};
    const rights = host.ownerRights;
    return connection.kind === "connected" && rights?.kind === "refused" ? {kind: "refused", problem: rights.openingProblem} : LOCAL_SERVER;
}

async function serverFolders(project: EditorAppProject, host: ProjectWorldHost): Promise<FolderSource | undefined> {
    const connection = await ProjectServerClient.connection(serverAccessOf(project, host)?.fetch ?? host.fetch, host.ownerRights);
    if (connection.kind !== "connected") return undefined;
    const {client} = connection, {pickFolder, browse} = client.capabilities;
    return {
        systemDialogOrNone: pickFolder ? () => client.pickFolder() : undefined,
        listingOrNone: browse ? path => client.browse(path) : undefined,
    };
}

async function usableHostOrNone(world: World): Promise<ProjectWorldHost | undefined> {
    const parameters = world.resources.tryGet(LaunchParameters);
    return nestingRefusalOf(parameters) === undefined ? await projectWorldHostOrNone(world, parameters) : undefined;
}

async function openProjectSession(project: EditorAppProject, launch: ProjectSessionLaunch, unauthorizedHost: ProjectWorldHost, pairingCodeOrNone: string | undefined): Promise<ProjectOpening> {
    const authorized = await authorizedHost(project, unauthorizedHost, pairingCodeOrNone);
    if ("kind" in authorized) {
        project.notice("warn", authorized.problem);
        return authorized;
    }
    const {host, sharedOriginOrNone} = authorized;
    const {projectPath} = launch;
    const refusal = inPageProjects === undefined ? undefined : await refusalToOpen(project, inPageProjects, host, projectPath);
    if (refusal !== undefined) return {kind: "failed", problem: refusal};
    let problem = `Could not open ${projectPath}`;
    const report = (level: EditorNoticeLevel, text: string): void => {
        if (level === "error") problem = text;
        project.notice(level, text);
    };
    const session = new ProjectWorldSession({
        ...launch,
        ...host,
        report,
        onEvent: event => project.receive(event),
        onWorldChanged: (change, remap) => project.worldChanged(change, remap),
        onGameCodeBuilt: build => {
            project.gameCode.built(build);
            project.code.report(build.typeDiagnostics ?? []);
        },
        onGameCodeFailed: errors => project.code.report(errors),
        onGameCodeRepaired: () => project.code.repaired = true,
        prompts: project.prompts,
        loadEditorExtensions: async bundleUrlOrNone => {
            if (bundleUrlOrNone !== undefined) shareEditorModules();
            const factories = await loadedFieldDrawers(bundleUrlOrNone, {fetch: host.fetch, reportError: text => project.notice("error", text)});
            if (project.session === session) launch.fieldDrawers.factories = factories;
        },
    });
    project.session = session;
    project.sharedOriginOrNone = sharedOriginOrNone;
    project.stackMapper = host.stackMapper;
    const opened = await session.open().catch(error => {
        report("error", errorText(error));
        return false;
    });
    const services = session.services;
    if (opened && services !== undefined) return {kind: "opened", path: sharedOriginOrNone ?? services.path, name: services.name, ...inPageProjects === undefined ? {} : {isInLibrary: IS_IN_LIBRARY}};
    session.dispose();
    if (project.session === session) project.session = undefined;
    return {kind: "failed", problem};
}

async function createProjectSession(project: EditorAppProject, launch: ProjectSessionLaunch, unauthorizedHost: ProjectWorldHost, request: NewProjectRequest): Promise<ProjectOpening> {
    const authorized = await authorizedHost(project, unauthorizedHost, undefined);
    if ("kind" in authorized) return {kind: "failed", problem: authorized.problem};
    if (authorized.sharedOriginOrNone !== undefined) return {kind: "failed", problem: sharedServerCreationProblem(authorized.sharedOriginOrNone)};
    const connection = await ProjectServerClient.connection(authorized.host.fetch, authorized.host.ownerRights);
    if (connection.kind !== "connected") return {kind: "failed", problem: NO_PROJECT_CREATION};
    const created = await connection.client.create(launch.projectPath, request.name, request.template);
    return await openProjectSession(project, {...launch, projectPath: created.path}, unauthorizedHost, undefined);
}

function sharedServerCreationProblem(origin: string): string {
    return `This editor edits the project ${origin} shares, so it cannot make projects on that machine; make the project there, or start your own editor with jsengine edit`;
}

function failedOpening(project: EditorAppProject, problem: string): Promise<ProjectOpening> {
    project.notice("error", problem);
    return Promise.resolve({kind: "failed", problem});
}

type SessionStart = (launch: ProjectSessionLaunch, host: ProjectWorldHost) => Promise<ProjectOpening>;

async function startedSession(world: World, project: EditorAppProject, projectPath: string, start: SessionStart): Promise<ProjectOpening> {
    const parameters = world.resources.tryGet(LaunchParameters);
    const refusal = nestingRefusalOf(parameters);
    if (refusal !== undefined) return await failedOpening(project, refusal);
    const host = await projectWorldHostOrNone(world, parameters);
    if (host === undefined) return await failedOpening(project, NO_PROJECT_WORLD_HOST_STATUS);
    const backend = activeRenderBackend(world);
    if (backend === undefined) return await failedOpening(project, NO_RENDER_BACKEND_STATUS);
    return await start({projectPath, backend, launchQuery: projectWorldQueryOf(parameters), fieldDrawers: world.resources.getOrCreate(EditorAppFieldDrawers)}, host);
}

export function projectOpenerOf(world: World, project: EditorAppProject): ProjectOpener {
    return {
        open: (projectPath, pairingCodeOrNone) => startedSession(world, project, projectPath, (launch, host) => openProjectSession(project, launch, host, pairingCodeOrNone)),
        create: (projectFolder, request) => startedSession(world, project, projectFolder, (launch, host) => createProjectSession(project, launch, host, request)),
        probe: async () => {
            const host = await usableHostOrNone(world);
            return host === undefined ? LOCAL_SERVER : await probedServer(world, project, host);
        },
        folders: async () => {
            const host = await usableHostOrNone(world);
            return host === undefined ? undefined : await serverFolders(project, host);
        },
    };
}

import type {World} from "@jsengine/engine/core";
import {optionalFeature} from "@jsengine/engine/platform";
import {LaunchParameters} from "@jsengine/engine/project";
import {activeRenderBackend} from "@jsengine/engine/rendering";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import {launchedInsideAnEditor, nestingRefusalOf, projectWorldQueryOf} from "../../model/editorNesting";
import type {LaunchParameterLookup} from "../../model/editorNesting";
import type {EditorNoticeLevel} from "../../model/editorSession";
import {errorText} from "../../model/errorText";
import {pairedConnection} from "../../model/projectServerPairing";
import type {ProjectOpener, ProjectOpening, ProjectServerProbe} from "../../model/projectStart";
import {providedProjectWorldHost} from "../../model/providedProjectWorldHost";
import {editorKeyValueStorage} from "../../model/recentProjects";
import {relayedProjectWorldHost} from "../../model/relayedProjectWorldHost";
import {wakingProjectWorldHost} from "../../model/wakingProjectWorldHost";
import {ProjectWorldSession} from "../../model/projectWorldSession";
import type {ProjectWorldHost} from "../../model/projectWorldSession";
import {BundleStackMapper} from "../../model/stackMapper";
import {ProjectServerAccess} from "../../project/projectServerAccess";
import {browserFetch, ProjectServerClient} from "../../project/projectServerClient";
import type {FetchRelayPort} from "../../project/relayedFetch";
import type {EditorAppProject} from "./editorAppProject";
import {NO_PROJECT_WORLD_HOST_STATUS, NO_RENDER_BACKEND_STATUS} from "./projectStatus";

const MODULE_WORKER: WorkerOptions = {type: "module"};
const LOCAL_SERVER: ProjectServerProbe = {kind: "local"};

let launcherRelayedHost: ProjectWorldHost | undefined;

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
    } : undefined);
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

function projectWorldHostOrNone(world: World, parametersOrNone: LaunchParameterLookup | undefined): ProjectWorldHost | undefined {
    const host = providedProjectWorldHost() ?? pageProjectWorldHostOrNone() ?? launcherRelayedHostOrNone(parametersOrNone);
    return host === undefined ? undefined : wakingProjectWorldHost(host, () => world.wake());
}

export function failingProjectOpener(problem: string): ProjectOpener {
    return {open: () => Promise.resolve({kind: "failed", problem})};
}

interface ProjectSessionLaunch {
    readonly projectPath: string;
    readonly backend: RenderBackendKind;
    readonly launchQuery: string;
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
    return {host: {...host, fetch: access.fetch, spawnWorker, authorizeUrl}, sharedOriginOrNone: shared ? access.origin : undefined};
}

async function probedServer(project: EditorAppProject, host: ProjectWorldHost): Promise<ProjectServerProbe> {
    const access = serverAccessOf(project, host);
    if (access === undefined) return LOCAL_SERVER;
    const connection = await ProjectServerClient.connection(access.fetch);
    const shared = connection.kind === "unpaired" || (connection.kind === "connected" && connection.client.sharedProjectOnly);
    return shared ? {kind: "shared", label: access.origin} : LOCAL_SERVER;
}

async function openProjectSession(project: EditorAppProject, launch: ProjectSessionLaunch, unauthorizedHost: ProjectWorldHost, pairingCodeOrNone: string | undefined): Promise<ProjectOpening> {
    const authorized = await authorizedHost(project, unauthorizedHost, pairingCodeOrNone);
    if ("kind" in authorized) {
        project.notice("warn", authorized.problem);
        return authorized;
    }
    const {host, sharedOriginOrNone} = authorized;
    const {projectPath} = launch;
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
    });
    project.session = session;
    project.stackMapper = host.stackMapper;
    const opened = await session.open().catch(error => {
        report("error", errorText(error));
        return false;
    });
    const services = session.services;
    if (opened && services !== undefined) return {kind: "opened", path: sharedOriginOrNone ?? services.path, name: services.name};
    session.dispose();
    if (project.session === session) project.session = undefined;
    return {kind: "failed", problem};
}

function failedOpening(project: EditorAppProject, problem: string): Promise<ProjectOpening> {
    project.notice("error", problem);
    return Promise.resolve({kind: "failed", problem});
}

export function projectOpenerOf(world: World, project: EditorAppProject): ProjectOpener {
    return {
        open: (projectPath, pairingCodeOrNone) => {
            const parameters = world.resources.tryGet(LaunchParameters);
            const refusal = nestingRefusalOf(parameters);
            if (refusal !== undefined) return failedOpening(project, refusal);
            const host = projectWorldHostOrNone(world, parameters);
            if (host === undefined) return failedOpening(project, NO_PROJECT_WORLD_HOST_STATUS);
            const backend = activeRenderBackend(world);
            if (backend === undefined) return failedOpening(project, NO_RENDER_BACKEND_STATUS);
            return openProjectSession(project, {projectPath, backend, launchQuery: projectWorldQueryOf(parameters)}, host, pairingCodeOrNone);
        },
        probe: async () => {
            const parameters = world.resources.tryGet(LaunchParameters);
            const host = nestingRefusalOf(parameters) === undefined ? projectWorldHostOrNone(world, parameters) : undefined;
            return host === undefined ? LOCAL_SERVER : await probedServer(project, host);
        },
    };
}

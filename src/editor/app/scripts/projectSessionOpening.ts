import type {World} from "@jsengine/engine/core";
import {optionalFeature} from "@jsengine/engine/platform";
import {LaunchParameters} from "@jsengine/engine/project";
import {activeRenderBackend} from "@jsengine/engine/rendering";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import {nestingRefusalOf, projectWorldQueryOf} from "../../model/editorNesting";
import type {EditorNoticeLevel} from "../../model/editorSession";
import {errorText} from "../../model/errorText";
import type {ProjectOpener, ProjectOpening} from "../../model/projectStart";
import {providedProjectWorldHost} from "../../model/providedProjectWorldHost";
import {ProjectWorldSession} from "../../model/projectWorldSession";
import type {ProjectWorldHost} from "../../model/projectWorldSession";
import {BundleStackMapper} from "../../model/stackMapper";
import {browserFetch} from "../../project/projectServerClient";
import type {EditorAppProject} from "./editorAppProject";
import {NO_PROJECT_WORLD_HOST_STATUS, NO_RENDER_BACKEND_STATUS} from "./projectStatus";

const MODULE_WORKER: WorkerOptions = {type: "module"};

function hasPageLocation(): boolean {
    return typeof location !== "undefined";
}

function pageProjectWorldHostOrNone(): ProjectWorldHost | undefined {
    return optionalFeature("dom", () => hasPageLocation() ? {
        fetch: browserFetch(),
        spawnWorker: (url: string) => new Worker(url, MODULE_WORKER),
        createCanvas: (widthPx: number, heightPx: number) => new OffscreenCanvas(widthPx, heightPx),
        stackMapper: new BundleStackMapper(location.href),
    } : undefined);
}

function projectWorldHostOrNone(): ProjectWorldHost | undefined {
    return providedProjectWorldHost() ?? pageProjectWorldHostOrNone();
}

export function failingProjectOpener(problem: string): ProjectOpener {
    return {open: () => Promise.resolve({kind: "failed", problem})};
}

interface ProjectSessionLaunch {
    readonly projectPath: string;
    readonly backend: RenderBackendKind;
    readonly launchQuery: string;
}

async function openProjectSession(project: EditorAppProject, launch: ProjectSessionLaunch, host: ProjectWorldHost): Promise<ProjectOpening> {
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
    if (opened && services !== undefined) return {kind: "opened", path: services.path, name: services.name};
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
        open: projectPath => {
            const parameters = world.resources.tryGet(LaunchParameters);
            const refusal = nestingRefusalOf(parameters);
            if (refusal !== undefined) return failedOpening(project, refusal);
            const host = projectWorldHostOrNone();
            if (host === undefined) return failedOpening(project, NO_PROJECT_WORLD_HOST_STATUS);
            const backend = activeRenderBackend(world);
            if (backend === undefined) return failedOpening(project, NO_RENDER_BACKEND_STATUS);
            return openProjectSession(project, {projectPath, backend, launchQuery: projectWorldQueryOf(parameters)}, host);
        },
    };
}

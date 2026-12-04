import type {InputEvent} from "../../engine/input/inputEvent";
import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import type {EditorEvent, EditorRequest, EditorResultOf} from "../editorProtocol";
import {sameGameTarget} from "../project/editorSettings";
import type {GameTarget, SimulatedTarget} from "../project/editorSettings";
import type {HttpFetch} from "../project/httpFetch";
import {isBuildFailedEvent, isRebuiltEvent, PROJECT_EVENT_BUILD_FAILED, PROJECT_EVENT_REBUILT} from "../project/projectServerApi";
import type {StreamingFetch} from "../project/serverEvents";
import {editorSessionOf} from "./editorSession";
import type {EditorEventSource, EditorNoticeLevel, EditorSession, EntityRemap} from "./editorSession";
import {errorText} from "./errorText";
import {RELOAD_FAILED_SUMMARY, RELOADING_SUMMARY, reloadIntoSession, reloadNotices} from "./hotReload";
import {PROJECT_WORLD_NOT_RUNNING} from "./projectPlayWorld";
import type {ProjectPlayWorld, ProjectWorldChange} from "./projectPlayWorld";
import {openProjectWorld} from "./projectWorldOpening";
import type {OpenedProjectWorld} from "./projectWorldOpening";
import {ProjectWorldFrames} from "./projectWorldFrames";
import {ProjectSceneViews} from "./projectSceneViews";
import type {ProjectServerServices} from "./projectServerServices";
import type {ProjectWorldFrame} from "./projectWorldFrames";
import type {ProjectWorldCanvasFactory} from "./projectWorldMessages";
import {ProjectWorldWorker} from "./projectWorldWorker";
import type {BundleStackMapper} from "./stackMapper";
import type {ProjectWorkerFactory} from "./projectWorker";

export interface ProjectWorldHost {
    readonly fetch: HttpFetch & StreamingFetch;
    readonly spawnWorker: ProjectWorkerFactory;
    readonly createCanvas: ProjectWorldCanvasFactory;
    readonly stackMapper?: BundleStackMapper;
}

export interface ProjectWorldSessionOptions extends ProjectWorldHost {
    readonly projectPath: string;
    readonly backend: RenderBackendKind;
    readonly report: (level: EditorNoticeLevel, text: string) => void;
    readonly launchQuery?: string;
    readonly onEvent?: (event: EditorEvent) => void;
    readonly onWorldChanged?: (change: ProjectWorldChange, remap: EntityRemap) => void;
}

const LINE_BREAK = "\n";
const PROJECT_WORLD_SIMULATED_TARGET: SimulatedTarget = "web";
const NO_REMAP: EntityRemap = new Map();

export function projectWorldTarget(backend: RenderBackendKind): GameTarget {
    return {target: PROJECT_WORLD_SIMULATED_TARGET, backend};
}

function nothingToStop(): void {
}

export class ProjectWorldSession implements ProjectPlayWorld {
    public readonly frames: ProjectWorldFrames;
    public readonly sceneViews: ProjectSceneViews;
    private readonly gameTarget: GameTarget;
    private project: OpenedProjectWorld | undefined;
    private current: ProjectWorldWorker | undefined;
    private stopFollowingEvents: () => void = nothingToStop;
    private starting = false;
    private reloading = false;
    private queuedWorkerUrl: string | undefined;
    private disposed = false;

    public constructor(private readonly options: ProjectWorldSessionOptions) {
        this.frames = new ProjectWorldFrames(options.backend);
        this.sceneViews = new ProjectSceneViews(options.backend, () => this.project?.name ?? options.projectPath, (level, text) => this.report(level, text));
        this.gameTarget = projectWorldTarget(options.backend);
    }

    public get running(): boolean {
        return this.current !== undefined;
    }

    public get services(): ProjectServerServices | undefined {
        return this.project?.services;
    }

    public request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>> {
        const current = this.current;
        return current === undefined ? Promise.reject(new Error(PROJECT_WORLD_NOT_RUNNING)) : current.client.request(request);
    }

    public sendInput(events: readonly InputEvent[]): void {
        this.current?.sendInput(events);
    }

    public editorSessionOver(events: EditorEventSource): EditorSession | undefined {
        const current = this.current, project = this.project;
        if (current === undefined || project === undefined) return undefined;
        const editorProject = {name: project.name, startScene: project.startScene};
        return editorSessionOf({client: current.client, events}, {files: project.files, project: editorProject, stackMapper: this.options.stackMapper}, {sceneFrames: this.sceneViews.frameInfo});
    }

    public async open(): Promise<boolean> {
        const project = await openProjectWorld(this.options.fetch, this.options.projectPath, this.gameTarget, (level, text) => this.report(level, text));
        if (project === undefined || this.disposed) return false;
        this.project = project;
        project.events.on(PROJECT_EVENT_REBUILT, data => {
            if (isRebuiltEvent(data) && sameGameTarget(data.gameTarget, this.gameTarget)) this.rebuilt(data.workerUrl);
        });
        project.events.on(PROJECT_EVENT_BUILD_FAILED, data => {
            if (isBuildFailedEvent(data)) this.report("error", `The game code did not build:${LINE_BREAK}${data.errors.join(LINE_BREAK)}`);
        });
        await this.startWorld(project, project.workerUrl);
        return !this.disposed;
    }

    public dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.queuedWorkerUrl = undefined;
        this.project?.events.close();
        this.follow(undefined);
        this.current?.dispose();
        this.current = undefined;
        this.sceneViews.dispose();
        this.frames.clear();
    }

    private report(level: EditorNoticeLevel, text: string): void {
        if (!this.disposed) this.options.report(level, text);
    }

    private makeCurrent(world: ProjectWorldWorker | undefined, change: ProjectWorldChange, remap: EntityRemap = NO_REMAP): void {
        this.current = world;
        this.follow(world);
        this.sceneViews.attach(world?.sceneViewPort);
        this.options.onWorldChanged?.(change, remap);
    }

    private follow(world: ProjectWorldWorker | undefined): void {
        this.stopFollowingEvents();
        const onEvent = this.options.onEvent;
        this.stopFollowingEvents = world === undefined || onEvent === undefined ? nothingToStop : world.events.onEvent(onEvent);
    }

    private spawnWorld(project: OpenedProjectWorld, workerUrl: string): Promise<ProjectWorldWorker> {
        const {fetch, spawnWorker, createCanvas, stackMapper, launchQuery} = this.options;
        stackMapper?.addBundle(workerUrl);
        return ProjectWorldWorker.start({
            workerUrl,
            launchQuery,
            files: project.files,
            fetch,
            frames: this.frames,
            spawnWorker,
            createCanvas,
            onFrame: (world, frame) => this.frameFrom(world, frame),
            onFailed: (world, text) => this.worldFailed(project, world, text),
        });
    }

    private frameFrom(world: ProjectWorldWorker, frame: ProjectWorldFrame): void {
        if (world === this.current && !this.disposed) this.frames.receive(frame);
        else frame.release();
    }

    private worldFailed(project: OpenedProjectWorld, world: ProjectWorldWorker, text: string): void {
        this.report("error", `${project.name} stopped: ${text}`);
        if (this.current !== world) return;
        this.makeCurrent(undefined, "stopped");
        world.dispose();
    }

    private async startWorld(project: OpenedProjectWorld, workerUrl: string): Promise<void> {
        this.starting = true;
        this.report("info", `Starting ${project.name}...`);
        try {
            const world = await this.spawnWorld(project, workerUrl);
            if (this.disposed) {
                world.dispose();
                return;
            }
            this.makeCurrent(world, "started");
            const {entities} = await world.client.request({op: "listEntities"});
            this.report("info", `Loaded ${project.name}: ${entities.length} entities`);
        } catch (error) {
            this.report("error", `Could not start ${project.name}: ${errorText(error)}`);
        } finally {
            this.starting = false;
            this.runQueuedReload();
        }
    }

    private rebuilt(workerUrl: string): void {
        const project = this.project;
        if (this.disposed || project === undefined) return;
        if (this.starting || this.reloading) this.queuedWorkerUrl = workerUrl;
        else if (this.current === undefined) void this.startWorld(project, workerUrl);
        else void this.reload(project, this.current, workerUrl);
    }

    private async reload(project: OpenedProjectWorld, previous: ProjectWorldWorker, workerUrl: string): Promise<void> {
        this.reloading = true;
        this.report("info", RELOADING_SUMMARY);
        try {
            const reloaded = await reloadIntoSession(previous.client, () => this.spawnWorld(project, workerUrl));
            if (this.disposed) {
                reloaded.session.dispose();
                return;
            }
            this.makeCurrent(reloaded.session, "reloaded", reloaded.remap);
            previous.dispose();
            for (const notice of reloadNotices(reloaded.imported.report, reloaded.imported.entities.length)) this.report(notice.level, notice.text);
        } catch (error) {
            this.report("error", `${RELOAD_FAILED_SUMMARY}, the previous game code keeps running: ${errorText(error)}`);
        } finally {
            this.reloading = false;
            this.runQueuedReload();
        }
    }

    private runQueuedReload(): void {
        const queued = this.queuedWorkerUrl;
        if (queued === undefined) return;
        this.queuedWorkerUrl = undefined;
        this.rebuilt(queued);
    }
}

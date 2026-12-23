import type {HostCommandScope} from "../../engine/hostCommands/hostCommandScope";
import type {HostedWorker} from "../../engine/hostedWorlds/hostedWorld";
import type {InputEvent} from "../../engine/input/inputEvent";
import {PROJECT_MANIFEST_FILE, validateProjectManifest} from "../../engine/project/projectManifest";
import {targetRenderDefaults} from "../../engine/project/projectTargets";
import type {ProjectTargets} from "../../engine/project/projectTargets";
import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import {FREE_RUNNING, POLLED_ONCE} from "../../engine/tasks/runOptions";
import type {TaskRunMode} from "../../engine/tasks/runOptions";
import type {EditorEvent, EditorRequest, EditorResultOf} from "../editorProtocol";
import {EDITOR_SETTINGS_FILE, sameGameTarget} from "../project/editorSettings";
import type {GameTarget} from "../project/editorSettings";
import type {HttpFetch} from "../project/httpFetch";
import {isBuildFailedEvent, isBuildSuccess, isRebuiltEvent, PROJECT_EVENT_BUILD_FAILED, PROJECT_EVENT_REBUILT} from "../project/projectServerApi";
import type {BuildProjectResult} from "../project/projectServerApi";
import {CachedNetworkPlaySettings, serverNetworkPlaySettings} from "../project/networkPlaySettings";
import type {NetworkPlaySettingsStore} from "../project/networkPlaySettings";
import type {StreamingFetch} from "../project/serverEvents";
import {editorSessionOf} from "./editorSession";
import type {EditorEventSource, EditorNoticeLevel, EditorPlaySessions, EditorSession, EntityRemap} from "./editorSession";
import type {GameCodeBuild} from "./gameCodeReport";
import {gameTargetLabelText, switchedTargetSummary} from "./gameTargetNames";
import {GRAPHICS_RESTART_TEXTS, HOT_RELOAD_TEXTS, reloadIntoSession, reloadNotices} from "./hotReload";
import type {ReloadTexts} from "./hotReload";
import {PROJECT_WORLD_NOT_RUNNING} from "./projectPlayWorld";
import type {ProjectPlayWorld, ProjectWorldChange} from "./projectPlayWorld";
import {openProjectWorld} from "./projectWorldOpening";
import type {OpenedProjectWorld} from "./projectWorldOpening";
import {ProjectWorldFrames} from "./projectWorldFrames";
import type {ProjectClientViews} from "./projectClientViews";
import {ProjectNetworkPlay} from "./projectNetworkPlay";
import type {ProjectClientWorldEvents} from "./projectNetworkPlay";
import {ProjectSceneViews} from "./projectSceneViews";
import type {ProjectServerServices} from "./projectServerServices";
import type {ProjectWorldFrame} from "./projectWorldFrames";
import type {ProjectWorldCanvasFactory} from "./projectWorldMessages";
import {projectWorldTarget, projectWorldTargetChoice, projectWorldTargetProblem} from "./projectWorldTargets";
import {ProjectWorldWorker} from "./projectWorldWorker";
import type {ProjectWorldNetworkJoin} from "./projectWorldWorker";
import type {ProjectWorldTextInput} from "./projectWorldTextInput";
import type {BundleStackMapper} from "./stackMapper";
import type {ProjectWorkerFactory} from "./projectWorker";
import {collaborationOf, globalWebSocketOrNone} from "./collabConnector";
import type {CollabWebSocketConstructor} from "../project/collabChannels";
import {CollabRole} from "../project/collabProtocol";
import type {WorkspaceCollaborationFactory} from "./workspaceCollaboration";
import {errorText} from "../../engine/debugging/errorText";

export interface ProjectWorldHost {
    readonly fetch: HttpFetch & StreamingFetch;
    readonly spawnWorker: ProjectWorkerFactory;
    readonly createCanvas: ProjectWorldCanvasFactory;
    readonly openHostCommandScope?: () => HostCommandScope;
    readonly stackMapper?: BundleStackMapper;
    readonly serverOrigin?: string;
    readonly authorizeUrl?: (url: string) => string;
    readonly webSocketOrNone?: CollabWebSocketConstructor;
}

export interface ProjectWorldSessionOptions extends ProjectWorldHost {
    readonly projectPath: string;
    readonly backend: RenderBackendKind;
    readonly report: (level: EditorNoticeLevel, text: string) => void;
    readonly launchQuery?: string;
    readonly onEvent?: (event: EditorEvent) => void;
    readonly onWorldChanged?: (change: ProjectWorldChange, remap: EntityRemap) => void;
    readonly loadEditorExtensions?: (bundleUrlOrNone: string | undefined) => Promise<void>;
    readonly onGameCodeBuilt?: (build: GameCodeBuild) => void;
}

interface BuiltWorld extends GameCodeBuild {
    readonly workerUrl: string;
    readonly editorExtensionsUrl?: string;
    readonly gameTarget: GameTarget;
}

interface ProjectWorldEvents extends ProjectClientWorldEvents {
    readonly graphicsLost?: (world: ProjectWorldWorker, text: string) => void;
}

interface WorldWorkerStart {
    readonly workerUrl: string;
    readonly runMode: TaskRunMode;
    readonly frames: ProjectWorldFrames;
    readonly events: ProjectWorldEvents;
    readonly network?: ProjectWorldNetworkJoin;
}

export const PROJECT_WORLD_RUN_MODE: TaskRunMode = POLLED_ONCE;
export const MIN_GRAPHICS_RESTART_INTERVAL_MS = 10_000;

const LINE_BREAK = "\n";
const NO_REMAP: EntityRemap = new Map();
const NEVER_MS = -Infinity;
const CELLS_BACKEND: RenderBackendKind = "cells";

function nothingToStop(): void {
}

export class ProjectWorldSession implements ProjectPlayWorld {
    public readonly frames: ProjectWorldFrames;
    public readonly sceneViews: ProjectSceneViews;
    private readonly networkPlay: ProjectNetworkPlay;
    private wantedTarget: GameTarget;
    private shownTarget: GameTarget;
    private project: OpenedProjectWorld | undefined;
    private current: ProjectWorldWorker | undefined;
    private targets: ProjectTargets | undefined;
    private stopFollowingEvents: () => void = nothingToStop;
    private stopFollowingManifest: () => void = nothingToStop;
    private starting = false;
    private reloading = false;
    private queued: BuiltWorld | undefined;
    private shownBuild: BuiltWorld | undefined;
    private graphicsRestartedAtMs = NEVER_MS;
    private disposed = false;
    private collaboration: WorkspaceCollaborationFactory | undefined;

    public constructor(private readonly options: ProjectWorldSessionOptions) {
        this.frames = new ProjectWorldFrames(options.backend);
        this.sceneViews = new ProjectSceneViews(options.backend, () => this.project?.name ?? options.projectPath, (level, text) => this.report(level, text));
        this.wantedTarget = this.shownTarget = projectWorldTarget(options.backend);
        this.networkPlay = new ProjectNetworkPlay({
            backend: options.backend,
            server: () => this.current,
            startClient: (network, frames, events) => this.startClientWorld({network, frames, events}),
            notice: (level, text) => this.report(level, text),
        });
    }

    public get running(): boolean {
        return this.current !== undefined;
    }

    public get playSessions(): EditorPlaySessions {
        return this.networkPlay.sessions;
    }

    public get clientViews(): ProjectClientViews {
        return this.networkPlay.views;
    }

    public get networkPlaySettings(): NetworkPlaySettingsStore | undefined {
        return this.networkPlay.settings;
    }

    public whenClientsStarted(): Promise<void> {
        return this.networkPlay.sessions.whenClientsStarted();
    }

    public get gameTarget(): GameTarget {
        return this.shownTarget;
    }

    public get pixelScale(): number | undefined {
        const {target, backend} = this.shownTarget;
        return backend === CELLS_BACKEND ? undefined : targetRenderDefaults(this.targets, target).pixelScale;
    }

    public get textInput(): ProjectWorldTextInput | undefined {
        return this.current?.textInput;
    }

    public get hostedWorker(): HostedWorker | undefined {
        return this.current;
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
        const extras = {sceneFrames: this.sceneViews.frameInfo, playSessions: this.networkPlay.sessions, collaboration: this.collaboration, role: project.role};
        return editorSessionOf({client: current.client, events}, {files: project.files, project: editorProject, stackMapper: this.options.stackMapper}, extras);
    }

    public async open(): Promise<boolean> {
        const project = await openProjectWorld(this.options.fetch, this.options.projectPath, projectWorldTargetChoice(this.options.backend), (level, text) => this.report(level, text));
        if (project === undefined || this.disposed) return false;
        const targetProblem = projectWorldTargetProblem(this.options.backend, project.gameTarget);
        if (targetProblem !== undefined) {
            project.events.close();
            this.report("error", `${project.name} is built for ${gameTargetLabelText(project.gameTarget)} and this editor cannot rebuild it: ${targetProblem}`);
            return false;
        }
        this.project = project;
        this.targets = project.targets;
        this.stopFollowingManifest = project.files.onChange(change => {
            if (change.paths.includes(PROJECT_MANIFEST_FILE)) void this.readTargets(project);
        });
        this.networkPlay.useSettings(new CachedNetworkPlaySettings(serverNetworkPlaySettings(project.services)));
        const {fetch, serverOrigin, authorizeUrl} = this.options;
        const webSocketOrNone = this.options.webSocketOrNone ?? globalWebSocketOrNone();
        this.collaboration = collaborationOf({projectId: project.id, fetch, serverOriginOrNone: serverOrigin, authorizeUrl, webSocketOrNone, presenceOrNone: project.events});
        this.wantedTarget = this.shownTarget = project.gameTarget;
        project.events.on(PROJECT_EVENT_REBUILT, data => {
            if (isRebuiltEvent(data) && sameGameTarget(data.gameTarget, this.wantedTarget)) this.rebuilt(data);
        });
        project.events.on(PROJECT_EVENT_BUILD_FAILED, data => {
            if (isBuildFailedEvent(data)) this.report("error", `The game code did not build:${LINE_BREAK}${data.errors.join(LINE_BREAK)}`);
        });
        this.options.onGameCodeBuilt?.(project);
        await this.startWorld(project, project);
        return !this.disposed;
    }

    public async switchTarget(gameTarget: GameTarget): Promise<void> {
        const project = this.project;
        if (project === undefined || this.disposed || sameGameTarget(gameTarget, this.wantedTarget)) return;
        const problem = projectWorldTargetProblem(this.options.backend, gameTarget);
        if (problem !== undefined) {
            this.report("error", problem);
            return;
        }
        this.wantedTarget = gameTarget;
        const label = gameTargetLabelText(gameTarget);
        await project.services.updateEditorSettings({gameTarget}).catch(error => this.report("warn", `Could not remember the target in ${EDITOR_SETTINGS_FILE}: ${errorText(error)}`));
        this.report("info", `Building the game code for ${label}...`);
        const built = await project.build(gameTarget).catch((error): BuildProjectResult => ({errors: [errorText(error)]}));
        if (this.disposed || !sameGameTarget(gameTarget, this.wantedTarget)) return;
        if (isBuildSuccess(built)) this.rebuilt(built);
        else this.report("error", `The game code did not build for ${label}:${LINE_BREAK}${built.errors.join(LINE_BREAK)}`);
    }

    public dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.queued = undefined;
        this.networkPlay.dispose();
        this.stopFollowingManifest();
        this.project?.events.close();
        this.follow(undefined);
        this.current?.dispose();
        this.current = undefined;
        this.sceneViews.dispose();
        this.frames.clear();
    }

    private async readTargets(project: OpenedProjectWorld): Promise<void> {
        const text = await project.files.readText(PROJECT_MANIFEST_FILE).catch(() => undefined);
        const validation = text === undefined ? undefined : validateProjectManifest(text);
        if (validation?.ok === true) this.targets = validation.manifest.targets;
    }

    private report(level: EditorNoticeLevel, text: string): void {
        if (!this.disposed) this.options.report(level, text);
    }

    private makeCurrent(world: ProjectWorldWorker | undefined, change: ProjectWorldChange, remap: EntityRemap = NO_REMAP): void {
        this.current = world;
        if (world === undefined) this.networkPlay.sessions.stopped();
        this.follow(world);
        this.sceneViews.attach(world?.sceneViewPort);
        this.options.onWorldChanged?.(change, remap);
    }

    private showBuild(built: BuiltWorld): void {
        this.shownBuild = built;
        const gameTarget = built.gameTarget;
        if (sameGameTarget(gameTarget, this.shownTarget)) return;
        this.shownTarget = gameTarget;
        this.report("info", switchedTargetSummary(gameTarget));
    }

    private follow(world: ProjectWorldWorker | undefined): void {
        this.stopFollowingEvents();
        const onEvent = this.options.onEvent;
        this.stopFollowingEvents = world === undefined ? nothingToStop : world.events.onEvent(event => {
            this.networkPlay.serverEvent(event);
            onEvent?.(event);
        });
    }

    private startWorldWorker(project: OpenedProjectWorld, start: WorldWorkerStart): Promise<ProjectWorldWorker> {
        const {fetch, spawnWorker, createCanvas, openHostCommandScope, launchQuery} = this.options;
        return ProjectWorldWorker.start({
            workerUrl: start.workerUrl,
            runMode: start.runMode,
            launchQuery,
            files: project.files,
            fetch,
            frames: start.frames,
            spawnWorker,
            createCanvas,
            openHostCommandScope,
            ...(start.network === undefined ? {} : {network: start.network}),
            onFrame: start.events.frame,
            onFailed: start.events.failed,
            onGraphicsLost: start.events.graphicsLost,
        });
    }

    private spawnWorld(project: OpenedProjectWorld, workerUrl: string): Promise<ProjectWorldWorker> {
        this.options.stackMapper?.addBundle(workerUrl);
        return this.startWorldWorker(project, {
            workerUrl,
            runMode: PROJECT_WORLD_RUN_MODE,
            frames: this.frames,
            events: {
                frame: (world, frame) => this.frameFrom(world, frame),
                failed: (world, text) => this.worldFailed(project, world, text),
                graphicsLost: (world, text) => this.graphicsLost(project, world, text),
            },
        });
    }

    private async loadEditorExtensions(project: OpenedProjectWorld, built: BuiltWorld): Promise<void> {
        if (this.disposed) return;
        await this.options.loadEditorExtensions?.(project.role === CollabRole.Guest ? undefined : built.editorExtensionsUrl);
    }

    private startClientWorld(start: Omit<WorldWorkerStart, "workerUrl" | "runMode">): Promise<ProjectWorldWorker> {
        const project = this.project, server = this.current;
        if (this.disposed || project === undefined || server === undefined) return Promise.reject(new Error(PROJECT_WORLD_NOT_RUNNING));
        return this.startWorldWorker(project, {...start, workerUrl: server.workerUrl, runMode: FREE_RUNNING});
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

    private graphicsLost(project: OpenedProjectWorld, world: ProjectWorldWorker, text: string): void {
        if (world !== this.current || this.reloading || this.shownBuild === undefined) return;
        this.report("error", `${project.name} has no graphics: ${text}`);
        const nowMs = performance.now();
        if (nowMs - this.graphicsRestartedAtMs < MIN_GRAPHICS_RESTART_INTERVAL_MS) {
            this.report("error", GRAPHICS_RESTART_TEXTS.failed);
            return;
        }
        this.graphicsRestartedAtMs = nowMs;
        void this.reload(project, world, this.shownBuild, GRAPHICS_RESTART_TEXTS);
    }

    private async startWorld(project: OpenedProjectWorld, built: BuiltWorld): Promise<void> {
        this.starting = true;
        this.report("info", `Starting ${project.name}...`);
        try {
            const world = await this.spawnWorld(project, built.workerUrl);
            await this.loadEditorExtensions(project, built);
            if (this.disposed) {
                world.dispose();
                return;
            }
            this.showBuild(built);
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

    private rebuilt(built: BuiltWorld): void {
        const project = this.project;
        if (this.disposed || project === undefined) return;
        this.options.onGameCodeBuilt?.(built);
        if (this.starting || this.reloading) this.queued = built;
        else if (this.current === undefined) void this.startWorld(project, built);
        else void this.reload(project, this.current, built, HOT_RELOAD_TEXTS);
    }

    private async reload(project: OpenedProjectWorld, previous: ProjectWorldWorker, built: BuiltWorld, texts: ReloadTexts): Promise<void> {
        this.reloading = true;
        this.report("info", texts.starting);
        this.networkPlay.sessions.suspend();
        try {
            const reloaded = await reloadIntoSession(previous.client, () => this.spawnWorld(project, built.workerUrl));
            await this.loadEditorExtensions(project, built);
            if (this.disposed) {
                reloaded.session.dispose();
                return;
            }
            this.showBuild(built);
            this.makeCurrent(reloaded.session, "reloaded", reloaded.remap);
            previous.dispose();
            for (const notice of reloadNotices(reloaded.imported.report, reloaded.imported.entities.length, texts.done)) this.report(notice.level, notice.text);
        } catch (error) {
            this.report("error", `${texts.failed}: ${errorText(error)}`);
        } finally {
            this.reloading = false;
            if (!this.disposed) void this.networkPlay.sessions.resume();
            this.runQueuedReload();
        }
    }

    private runQueuedReload(): void {
        const queued = this.queued;
        if (queued === undefined) return;
        this.queued = undefined;
        this.rebuilt(queued);
    }
}

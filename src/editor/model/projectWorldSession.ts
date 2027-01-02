import type {HostCommandScope} from "../../engine/hostCommands/hostCommandScope";
import type {HostedWorker} from "../../engine/hostedWorlds/hostedWorld";
import type {InputEvent} from "../../engine/input/inputEvent";
import {PROJECT_MANIFEST_FILE, validateProjectManifest} from "../../engine/project/projectManifest";
import {targetRenderDefaults} from "../../engine/project/projectTargets";
import type {ProjectTargets} from "../../engine/project/projectTargets";
import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import {FREE_RUNNING, POLLED_ONCE} from "../../engine/tasks/runOptions";
import type {TaskRunMode} from "../../engine/tasks/runOptions";
import type {EditorEvent, EditorMode, EditorRequest, EditorResultOf} from "../editorProtocol";
import {EDITOR_SETTINGS_FILE, sameGameTarget} from "../project/editorSettings";
import type {GameTarget} from "../project/editorSettings";
import {isBuildFailedEvent, isBuildSuccess, isRebuiltEvent, PROJECT_EVENT_BUILD_FAILED, PROJECT_EVENT_REBUILT} from "../project/projectServerApi";
import type {BuildProjectResult} from "../project/projectServerApi";
import {CachedNetworkPlaySettings, serverNetworkPlaySettings} from "../project/networkPlaySettings";
import type {NetworkPlaySettingsStore} from "../project/networkPlaySettings";
import {editorSessionOf} from "./editorSession";
import type {EditorEventSource, EditorNoticeLevel, EditorPlaySessions, EditorSession, EntityRemap} from "./editorSession";
import type {GameCodeBuild} from "./gameCodeReport";
import {gameTargetLabelText, switchedTargetSummary} from "./gameTargetNames";
import {GRAPHICS_RESTART_TEXTS, HOT_RELOAD_TEXTS, PreviousGameSilentError, reloadIntoSession, reloadNotices} from "./hotReload";
import type {ReloadTexts} from "./hotReload";
import type {ChoicePrompts} from "./fileConflicts";
import {NO_CONTROLS, OwnControls} from "./ownControls";
import type {ControlsBuild} from "./ownControls";
import {PROJECT_WORLD_NOT_RUNNING} from "./projectPlayWorld";
import type {ProjectPlayWorld, ProjectWorldChange} from "./projectPlayWorld";
import {openProjectWorld} from "./projectWorldOpening";
import type {OpenedProjectWorld, ProjectServerReach} from "./projectWorldOpening";
import {ProjectWorldFrames} from "./projectWorldFrames";
import type {ProjectClientViews} from "./projectClientViews";
import {ProjectNetworkPlay} from "./projectNetworkPlay";
import type {ProjectClientWorldEvents} from "./projectNetworkPlay";
import {ProjectSceneViews} from "./projectSceneViews";
import {ProjectServerReturn} from "./projectServerReturn";
import type {ServerTrouble} from "./projectServerReturn";
import type {ProjectServerServices} from "./projectServerServices";
import type {ProjectWorldFrame} from "./projectWorldFrames";
import type {ProjectWorldCanvasFactory} from "./projectWorldMessages";
import {projectWorldTarget, projectWorldTargetChoice, projectWorldTargetProblem} from "./projectWorldTargets";
import {PULSE_INTERVAL_MS, REAL_PULSE_CLOCK, WorldHangWatch} from "./worldHangWatch";
import type {PulseClock} from "./worldHangWatch";
import type {WorldHang, WorldTrouble} from "./worldTrouble";
import {WorldRestarts} from "./worldRestarts";
import type {WorldRestart} from "./worldRestarts";
import {ProjectWorldWorker} from "./projectWorldWorker";
import type {ProjectWorldNetworkJoin} from "./projectWorldWorker";
import type {ProjectWorldTextInput} from "./projectWorldTextInput";
import type {BundleStackMapper} from "./stackMapper";
import type {ProjectWorkerFactory} from "./projectWorker";
import type {GameHostingOptions} from "./gameHosting";
import type {ServedPlayers} from "./servedPlayers";
import {BROKEN_CODE_TEXTS, WITHOUT_CODE_TEXTS} from "./guestAccess";
import type {ReadOnlyTexts} from "./guestAccess";
import {HostedGameLink} from "../project/hostedGameLink";
import type {HttpFetch} from "../project/httpFetch";
import type {HostedGameFetch} from "../project/hostedGameLink";
import {NO_OWNER_RIGHTS, ownerHeaders} from "../project/ownerRights";
import {collaborationOf, globalWebSocketOrNone} from "./collabConnector";
import type {WebSocketConstructor} from "../../engine/network";
import {CollabRole} from "../project/collabProtocol";
import type {WorkspaceCollaborationFactory} from "./workspaceCollaboration";
import {errorText} from "../../engine/debugging/errorText";

export interface ProjectWorldHost extends ProjectServerReach {
    readonly spawnWorker: ProjectWorkerFactory;
    readonly createCanvas: ProjectWorldCanvasFactory;
    readonly openHostCommandScope?: () => HostCommandScope;
    readonly stackMapper?: BundleStackMapper;
    readonly serverOrigin?: string;
    readonly authorizeUrl?: (url: string) => string;
    readonly pairAgain?: (code: string, role: CollabRole) => Promise<string | undefined>;
    readonly webSocketOrNone?: WebSocketConstructor;
    readonly isShown?: () => boolean;
    readonly wake?: () => void;
    readonly quietFetch?: HostedGameFetch;
    readonly fetchForGame?: HttpFetch;
    readonly storageKeyOf?: (projectPath: string) => string;
}

export interface ProjectWorldSessionOptions extends ProjectWorldHost {
    readonly projectPath: string;
    readonly backend: RenderBackendKind;
    readonly report: (level: EditorNoticeLevel, text: string) => void;
    readonly launchQuery?: string;
    readonly onEvent?: (event: EditorEvent) => void;
    readonly onWorldChanged?: (change: ProjectWorldChange, remap: EntityRemap) => Promise<void> | void;
    readonly loadEditorExtensions?: (bundleUrlOrNone: string | undefined) => Promise<void>;
    readonly prompts?: ChoicePrompts;
    readonly onGameCodeBuilt?: (build: GameCodeBuild) => void;
    readonly onGameCodeFailed?: (errors: readonly string[]) => void;
    readonly onGameCodeRepaired?: () => void;
    readonly pulseClock?: PulseClock;
    readonly requestTimeoutMs?: number;
}

interface BuiltWorld extends GameCodeBuild, ControlsBuild {
    readonly workerUrl: string;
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
    readonly players?: ServedPlayers;
    readonly givenUp?: AbortSignal;
}

export const PROJECT_WORLD_RUN_MODE: TaskRunMode = POLLED_ONCE;
export const MIN_GRAPHICS_RESTART_INTERVAL_MS = 10_000;

const LINE_BREAK = "\n";
const NO_REMAP: EntityRemap = new Map();
const NEVER_MS = -Infinity;
const CELLS_BACKEND: RenderBackendKind = "cells";
const EDIT_MODE: EditorMode = "edit";
const MS_PER_SECOND = 1_000;
const RESTART_CHOSEN_TEXT = "it was restarted";

function nothingToStop(): void {
}

function alwaysShown(): boolean {
    return true;
}

function hangText(silentMs: number, systemOrNone: string | undefined): string {
    const text = `the game code did not answer for ${Math.round(silentMs / MS_PER_SECOND)} s`;
    return systemOrNone === undefined ? text : `${text}; ${systemOrNone} was running`;
}

function staysStoppedText(name: string): string {
    return `${name} stopped again right after it was started, so it stays stopped until its code changes or you start it again. Your unsaved edits are kept.`;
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
    private serverReturn: ProjectServerReturn | undefined;
    private readonly clock: PulseClock;
    private readonly restarts = new WorldRestarts();
    private watch: WorldHangWatch | undefined;
    private stopWatching: () => void = nothingToStop;
    private mode = EDIT_MODE;
    private starting: AbortController | undefined;
    private startedBuild: BuiltWorld | undefined;
    private loadingBuild: BuiltWorld | undefined;
    private reloading = false;
    private queued: BuiltWorld | undefined;
    private shownBuild: BuiltWorld | undefined;
    private graphicsRestartedAtMs = NEVER_MS;
    private disposed = false;
    private collaboration: WorkspaceCollaborationFactory | undefined;
    private controls: OwnControls | undefined;

    public constructor(private readonly options: ProjectWorldSessionOptions) {
        this.clock = options.pulseClock ?? REAL_PULSE_CLOCK;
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

    public get trouble(): WorldTrouble | undefined {
        const watch = this.watch;
        if (watch !== undefined) return watch.hangs ? this.hangOf(watch) : undefined;
        return this.startedBuild === undefined || this.starting !== undefined || this.disposed ? undefined : {kind: "stopped"};
    }

    private hangOf(watch: WorldHangWatch): WorldHang {
        const newest = this.queued ?? this.loadingBuild;
        return {
            kind: "hangs",
            silentMs: watch.silentMs,
            restartsItself: watch.restartsItself,
            systemOrNone: this.current?.runningSystem.nameOrNone,
            newCodeWaits: newest !== undefined && newest !== this.shownBuild,
            noticeIsDue: watch.noticeIsDue,
        };
    }

    public get serverTrouble(): ServerTrouble | undefined {
        return this.serverReturn?.trouble;
    }

    public async pairAgain(code: string): Promise<string | undefined> {
        const project = this.project;
        if (project === undefined) return undefined;
        const problem = await this.options.pairAgain?.(code, project.role);
        if (problem === undefined) project.events.retryNow();
        return problem;
    }

    public restart(): void {
        const project = this.project, world = this.current, watch = this.watch, built = this.startedBuild;
        if (project === undefined || this.disposed || this.starting !== undefined) return;
        if (world !== undefined && watch !== undefined) this.worldFailed(project, world, RESTART_CHOSEN_TEXT, watch.lastAnsweredMs);
        if (this.current === undefined && this.starting === undefined && !this.reloading && built !== undefined) void this.startWorld(project, built);
    }

    public keepWaiting(): void {
        this.watch?.keepWaiting();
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
        const editorProject = {name: project.name, startScene: project.startScene, storageKey: this.options.storageKeyOf?.(project.services.path)};
        const extras = {sceneFrames: this.sceneViews.frameInfo, playSessions: this.networkPlay.sessions, collaboration: this.collaboration, role: project.role, ...this.readOnlyTexts(project)};
        return editorSessionOf({client: current.client, events}, {files: project.files, project: editorProject}, extras);
    }

    public get withoutCode(): boolean {
        return this.project?.withoutCode === true;
    }

    public get codeErrors(): readonly string[] | undefined {
        return this.project?.codeErrors;
    }

    public get projectIdOrNone(): string | undefined {
        return this.project?.id;
    }

    public async open(): Promise<boolean> {
        const project = await openProjectWorld(this.options, this.options.projectPath, projectWorldTargetChoice(this.options.backend), (level, text) => this.report(level, text));
        if (project === undefined || this.disposed) return false;
        const targetProblem = projectWorldTargetProblem(this.options.backend, project.gameTarget);
        if (targetProblem !== undefined) {
            project.events.close();
            this.report("error", `${project.name} is built for ${gameTargetLabelText(project.gameTarget)} and this editor cannot rebuild it: ${targetProblem}`);
            return false;
        }
        this.project = project;
        this.controls = this.controlsOf(project);
        this.targets = project.targets;
        this.serverReturn = new ProjectServerReturn(project.events, {
            openAgain: () => project.openAgain(),
            returned: () => this.catchUpWithServer(project),
            changed: () => this.options.wake?.(),
        });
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
            if (isBuildFailedEvent(data)) this.reportFailedBuild(data.errors);
        });
        if (project.codeErrors === undefined) this.options.onGameCodeBuilt?.(project);
        else this.reportFailedBuild(project.codeErrors);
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
        this.starting?.abort();
        this.controls?.dispose();
        this.networkPlay.dispose();
        this.stopFollowingManifest();
        this.serverReturn?.stop();
        this.project?.events.close();
        this.follow(undefined);
        this.watchForHangs(undefined);
        this.current?.dispose();
        this.current = undefined;
        this.sceneViews.dispose();
        this.frames.clear();
    }

    private async catchUpWithServer(project: OpenedProjectWorld): Promise<void> {
        await project.announceMissedChanges().catch(() => undefined);
        const built = await project.currentBuildOrNone(this.wantedTarget).catch(() => undefined);
        if (built === undefined || this.disposed) return;
        if (isBuildSuccess(built)) this.rebuilt(built);
        else this.reportFailedBuild(built.errors);
    }

    private readOnlyTexts({withoutCode, codeErrors}: OpenedProjectWorld): {readonly readOnlyTexts?: ReadOnlyTexts} {
        if (codeErrors !== undefined) return {readOnlyTexts: BROKEN_CODE_TEXTS};
        return withoutCode ? {readOnlyTexts: WITHOUT_CODE_TEXTS} : {};
    }

    private reportFailedBuild(errors: readonly string[]): void {
        this.options.onGameCodeFailed?.(errors);
        this.report("error", `The game code did not build:${LINE_BREAK}${errors.join(LINE_BREAK)}`);
    }

    private async readTargets(project: OpenedProjectWorld): Promise<void> {
        const text = await project.files.readText(PROJECT_MANIFEST_FILE).catch(() => undefined);
        const validation = text === undefined ? undefined : validateProjectManifest(text);
        if (validation?.ok === true) this.targets = validation.manifest.targets;
    }

    private report(level: EditorNoticeLevel, text: string): void {
        if (!this.disposed) this.options.report(level, text);
    }

    private async makeCurrent(world: ProjectWorldWorker | undefined, change: ProjectWorldChange, remap: EntityRemap = NO_REMAP): Promise<void> {
        this.current = world;
        if (change !== "reloaded") this.mode = EDIT_MODE;
        this.watchForHangs(world);
        if (world === undefined) this.networkPlay.sessions.stopped();
        this.follow(world);
        this.sceneViews.attach(world?.sceneViewPort);
        await this.options.onWorldChanged?.(change, remap);
        if (world !== undefined) void this.controls?.askAboutChanges();
    }

    private watchForHangs(world: ProjectWorldWorker | undefined): void {
        this.stopWatching();
        this.stopWatching = nothingToStop;
        this.watch = undefined;
        const project = this.project;
        if (world === undefined || project === undefined) return;
        const clock = this.clock;
        const watch: WorldHangWatch = this.watch = new WorldHangWatch({
            now: () => clock.now(),
            isShown: this.options.isShown ?? alwaysShown,
            isEditing: () => this.mode === EDIT_MODE,
            requestsTakeLong: () => world.client.busyWithLongRequest,
            ask: pulse => world.askForPulse(pulse),
            restart: silentMs => this.worldFailed(project, world, hangText(silentMs, world.runningSystem.nameOrNone), watch.lastAnsweredMs),
        });
        world.onPulseAnswered(pulse => {
            const noticed = watch.noticeIsDue;
            watch.answered(pulse);
            if (noticed) this.options.wake?.();
            if (watch === this.watch) this.runQueuedReload();
        });
        this.stopWatching = clock.every(PULSE_INTERVAL_MS, () => {
            watch.tick();
            if (watch.noticeIsDue) this.options.wake?.();
        });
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
            if (event.kind === "modeChanged") this.mode = event.mode;
            this.networkPlay.serverEvent(event);
            onEvent?.(event);
        });
    }

    private startWorldWorker(project: OpenedProjectWorld, start: WorldWorkerStart): Promise<ProjectWorldWorker> {
        const {fetch, fetchForGame = fetch, spawnWorker, createCanvas, openHostCommandScope, launchQuery, requestTimeoutMs} = this.options;
        return ProjectWorldWorker.start({
            workerUrl: start.workerUrl,
            runMode: start.runMode,
            launchQuery,
            requestTimeoutMs,
            files: project.files,
            fetch: fetchForGame,
            frames: start.frames,
            spawnWorker,
            createCanvas,
            openHostCommandScope,
            ...(start.network === undefined ? {} : {network: start.network}),
            ...(start.players === undefined ? {hosting: this.hostingFor(project, start.workerUrl)} : {players: start.players}),
            ...(start.givenUp === undefined ? {} : {givenUp: start.givenUp}),
            onFrame: start.events.frame,
            onFailed: start.events.failed,
            onGraphicsLost: start.events.graphicsLost,
        });
    }

    private hostingFor(project: OpenedProjectWorld, workerUrl: string): GameHostingOptions {
        const {ownerRights = NO_OWNER_RIGHTS, quietFetch = this.options.fetch} = this.options;
        return {
            openPortOrNone: ownerRights.kind === "owner" ? request => HostedGameLink.open(quietFetch, ownerHeaders(ownerRights), request) : undefined,
            startServer: (players, failed) => this.startWorldWorker(project, {
                workerUrl,
                players,
                runMode: FREE_RUNNING,
                frames: new ProjectWorldFrames(CELLS_BACKEND),
                events: {frame: (_world, frame) => frame.release(), failed: (_world, text) => failed(text)},
            }),
            notice: (level, text) => this.report(level, text),
        };
    }

    private spawnWorld(project: OpenedProjectWorld, workerUrl: string, givenUp?: AbortSignal): Promise<ProjectWorldWorker> {
        this.options.stackMapper?.addBundle(workerUrl);
        return this.startWorldWorker(project, {
            workerUrl,
            runMode: PROJECT_WORLD_RUN_MODE,
            frames: this.frames,
            givenUp,
            events: {
                frame: (world, frame) => this.frameFrom(world, frame),
                failed: (world, text) => this.worldFailed(project, world, text),
                graphicsLost: (world, text) => this.graphicsLost(project, world, text),
            },
        });
    }

    private async loadEditorExtensions(project: OpenedProjectWorld, built: BuiltWorld): Promise<void> {
        if (this.disposed) return;
        await this.controls?.show(project.role === CollabRole.Guest ? NO_CONTROLS : built);
    }

    private controlsOf({controls}: OpenedProjectWorld): OwnControls {
        const {prompts, loadEditorExtensions} = this.options;
        return new OwnControls({
            access: controls,
            promptsOrNone: prompts,
            load: async bundleUrlOrNone => await loadEditorExtensions?.(bundleUrlOrNone),
            report: (level, text) => this.report(level, text),
        });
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

    private worldFailed(project: OpenedProjectWorld, world: ProjectWorldWorker, text: string, lastAnsweredMs: number = this.clock.now()): void {
        this.report("error", `${project.name} stopped: ${text}`);
        if (this.current !== world) return;
        const restart: WorldRestart | undefined = this.mode === EDIT_MODE ? this.restarts.afterEditingFailed(lastAnsweredMs) : "started";
        void this.makeCurrent(undefined, "stopped");
        world.dispose();
        const built = this.shownBuild;
        if (this.reloading || built === undefined) return;
        if (this.queued !== undefined) this.runQueuedReload();
        else if (restart === undefined) this.report("error", staysStoppedText(project.name));
        else void this.startWorld(project, built, restart);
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

    private async startWorld(project: OpenedProjectWorld, built: BuiltWorld, restart?: WorldRestart): Promise<void> {
        const starting = this.starting = new AbortController();
        this.startedBuild = this.loadingBuild = built;
        this.report("info", `Starting ${project.name}...`);
        const world = await this.startedWorldOrNone(project, built, starting.signal);
        this.starting = this.loadingBuild = undefined;
        if (world !== undefined) {
            this.showBuild(built);
            if (restart === undefined) this.restarts.forget();
            const settled = restart === undefined ? undefined : this.restarts.started(restart);
            void this.makeCurrent(world, restart ?? "started").finally(() => settled?.(this.clock.now()));
            await this.reportLoaded(project, world);
        }
        this.runQueuedReload();
    }

    private async startedWorldOrNone(project: OpenedProjectWorld, built: BuiltWorld, givenUp: AbortSignal): Promise<ProjectWorldWorker | undefined> {
        try {
            const world = await this.spawnWorld(project, built.workerUrl, givenUp);
            await this.loadEditorExtensions(project, built);
            if (!this.disposed && !givenUp.aborted) return world;
            world.dispose();
        } catch (error) {
            if (!givenUp.aborted) this.report("error", `Could not start ${project.name}: ${errorText(error)}`);
        }
        return undefined;
    }

    private async reportLoaded(project: OpenedProjectWorld, world: ProjectWorldWorker): Promise<void> {
        try {
            const {entities} = await world.client.request({op: "listEntities"});
            this.report("info", `Loaded ${project.name}: ${entities.length} entities`);
        } catch (error) {
            if (world === this.current) this.report("error", errorText(error));
        }
    }

    private rebuilt(built: BuiltWorld): void {
        const project = this.project;
        if (this.disposed || project === undefined) return;
        this.options.onGameCodeBuilt?.(built);
        if (project.codeErrors !== undefined) {
            this.options.onGameCodeRepaired?.();
            return;
        }
        if (this.isNewestBuild(built)) return;
        this.queued = built;
        if (this.starting !== undefined) this.starting.abort();
        else if (!this.reloading) this.runQueuedReload();
    }

    private isNewestBuild(built: BuiltWorld): boolean {
        const newest = this.queued ?? this.loadingBuild ?? (this.current === undefined ? undefined : this.shownBuild);
        return newest !== undefined && newest.workerUrl === built.workerUrl && newest.editorExtensionsUrl === built.editorExtensionsUrl && sameGameTarget(newest.gameTarget, built.gameTarget);
    }

    private async reload(project: OpenedProjectWorld, previous: ProjectWorldWorker, built: BuiltWorld, texts: ReloadTexts): Promise<void> {
        this.reloading = true;
        this.loadingBuild = built;
        this.report("info", texts.starting);
        this.networkPlay.sessions.suspend();
        try {
            const reloaded = await reloadIntoSession(previous.client, () => this.spawnWorld(project, built.workerUrl), {prepare: () => this.loadEditorExtensions(project, built)});
            if (this.disposed) {
                reloaded.session.dispose();
                return;
            }
            this.showBuild(built);
            this.restarts.forget();
            void this.makeCurrent(reloaded.session, "reloaded", reloaded.remap);
            previous.dispose();
            for (const notice of reloadNotices(reloaded.imported.report, reloaded.imported.entities.length, texts.done)) this.report(notice.level, notice.text);
        } catch (error) {
            if (this.current !== previous) return;
            if (error instanceof PreviousGameSilentError && built !== this.shownBuild) this.queued ??= built;
            else this.report("error", `${texts.failed}: ${errorText(error)}`);
        } finally {
            this.reloading = false;
            this.loadingBuild = undefined;
            if (!this.disposed) this.goOnAfterReload(built);
        }
    }

    private goOnAfterReload(built: BuiltWorld): void {
        if (this.current !== undefined) void this.networkPlay.sessions.resume();
        else this.queued ??= built;
        this.runQueuedReload();
    }

    private runQueuedReload(): void {
        const project = this.project, built = this.queued, current = this.current;
        if (built === undefined || project === undefined || this.disposed || this.starting !== undefined || this.reloading) return;
        if (current !== undefined && this.watch?.answerIsOverdue === true) {
            this.watch.stopWaiting();
            this.options.wake?.();
            return;
        }
        this.queued = undefined;
        if (current === undefined) void this.startWorld(project, built);
        else void this.reload(project, current, built, HOT_RELOAD_TEXTS);
    }
}

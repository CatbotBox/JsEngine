import {errorFramesOf} from "../../engine/debugging/errorStack";
import type {InputEvent, InputEventSink} from "../../engine/input/inputEvent";
import {editorSessionOf} from "../model/editorSession";
import type {EditorNoticeLevel, EditorProject, EditorSession} from "../model/editorSession";
import {RELOAD_FAILED_SUMMARY, RELOADED_SUMMARY, RELOADING_SUMMARY, reloadIntoSession, reloadNotices} from "../model/hotReload";
import type {ClientViewSlot, EditorShell, GameViewWatcher, SceneViewSlot, SceneViewSlotWatcher, UiViewSlot, UiViewSlotWatcher} from "../page/editorShellContract";
import {installDomInput} from "../../hosts/web/domInput";
import type {CellArea} from "../../hosts/web/cellArea";
import {sameGameTarget} from "../project/editorSettings";
import type {GameTarget} from "../project/editorSettings";
import type {NetworkPlaySettingsStore} from "../project/networkPlaySettings";
import type {ProjectFileSystem} from "../project/projectFileSystem";
import type {SceneViewId} from "../project/dockPanelIds";
import {BundleStackMapper} from "../model/stackMapper";
import {gameTargetLabelText, switchedTargetSummary} from "../model/gameTargetNames";
import type {SessionGamepadRoute} from "./editorGamepads";
import type {NetworkPlayClientStart, NetworkPlaySessions} from "../model/networkPlaySessions";
import {followSavedNetworkConditions, isPlayStopped, networkPlaySessionsOver} from "../model/networkPlayWorlds";
import type {NetworkPlayClientWorld} from "../model/networkPlayWorlds";
import type {WorkspaceCollaborationFactory} from "../model/workspaceCollaboration";
import type {CollabRole} from "../project/collabProtocol";
import {ProjectWorkerSession} from "./projectWorkerSession";
import type {EditorViewports, SessionVisibility} from "./projectWorkerSession";
import type {EditorViewport, SceneViewport} from "./editorViewport";
import type {UiViewport} from "./uiViewport";

export interface WorkerBuild {
    readonly workerUrl: string;
    readonly gameTarget: GameTarget;
}

export type EditorViewportFactory = (gameTarget: GameTarget, container: HTMLElement, visible: boolean) => EditorViewport;
export type SceneViewportFactory = (gameTarget: GameTarget, container: HTMLElement, visible: boolean) => SceneViewport;
export type UiViewportFactory = (gameTarget: GameTarget, container: HTMLElement, visible: boolean) => UiViewport;

export interface ProjectRunnerOptions {
    readonly shell: EditorShell;
    readonly gameTarget: GameTarget;
    readonly gameContainer: HTMLElement;
    readonly viewportFor: EditorViewportFactory;
    readonly sceneViewportFor: SceneViewportFactory;
    readonly uiViewportFor: UiViewportFactory;
    readonly onTargetChanged: (gameTarget: GameTarget) => void;
    readonly files: ProjectFileSystem;
    readonly project: EditorProject;
    readonly search: string;
    readonly onReady: () => void;
    readonly onStopped: () => void;
    readonly gamepads?: SessionGamepadRoute;
    readonly networkPlay?: NetworkPlaySettingsStore;
    readonly collaboration?: WorkspaceCollaborationFactory;
    readonly role?: CollabRole;
}

const VISIBLE: SessionVisibility = {visible: true};
const HIDDEN: SessionVisibility = {visible: false};
const VISIBLE_VIEWPORT = true;
const HIDDEN_VIEWPORT = false;
const NO_SCENE_VIEWS: ReadonlyMap<SceneViewId, boolean> = new Map();
const CANVAS_SELECTOR = "canvas";
const NO_CLIENT_SLOTS: readonly ClientViewSlot[] = [];
const GAME_VIEW_SHOWN = true;

function nothingToStop(): void {
}

function describeError(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

interface SceneSlotState {
    readonly slot: SceneViewSlot;
    shown: boolean;
}

interface UiSlotState {
    readonly slot: UiViewSlot;
    shown: boolean;
}

function disposeViewports(viewports: EditorViewports): void {
    for (const viewport of viewports.scenes.values()) viewport.dispose();
    viewports.game.dispose();
}

export class ProjectRunner {
    public readonly input: InputEventSink = {
        enqueue: (event: InputEvent) => this.current?.input.enqueue(event),
    };

    public readonly sceneViews: SceneViewSlotWatcher = {
        opened: (slot, shown) => this.sceneViewOpened(slot, shown),
        shown: (view, shown) => this.sceneViewShown(view, shown),
        closed: view => this.sceneViewClosed(view),
    };

    public readonly gameView: GameViewWatcher = {
        shown: shown => this.gameViewShown(shown),
    };

    public readonly uiView: UiViewSlotWatcher = {
        opened: (slot, shown) => this.uiViewOpened(slot, shown),
        shown: shown => this.uiViewShown(shown),
    };

    private readonly stackMapper = new BundleStackMapper(location.href);
    private readonly sceneSlots = new Map<SceneViewId, SceneSlotState>();
    private uiSlot: UiSlotState | undefined;
    private uiViewport: UiViewport | undefined;
    private readonly networkPlay: NetworkPlaySessions<MessagePort, ClientViewSlot>;
    private current: ProjectWorkerSession | undefined;
    private viewports: EditorViewports;
    private mounted = false;
    private reloading = false;
    private queuedBuild: WorkerBuild | undefined;
    private stopped = false;
    private workerUrl = "";
    private gameShown = GAME_VIEW_SHOWN;
    private clientSlots: readonly ClientViewSlot[] = NO_CLIENT_SLOTS;
    private stopWatchingPlay: () => void = nothingToStop;

    public constructor(private readonly options: ProjectRunnerOptions) {
        this.viewports = {game: options.viewportFor(options.gameTarget, options.gameContainer, VISIBLE_VIEWPORT), scenes: new Map()};
        this.networkPlay = networkPlaySessionsOver<MessagePort, ClientViewSlot>({
            settings: () => options.networkPlay,
            server: () => this.current,
            channel: () => new MessageChannel(),
            views: {
                open: count => this.clientSlots = options.shell.openClientViews(count),
                focus: client => this.clientSlots.find(slot => slot.client === client)?.viewport.querySelector(CANVAS_SELECTOR)?.focus(),
                close: () => {
                    this.clientSlots = NO_CLIENT_SLOTS;
                    options.shell.closeClientViews();
                },
            },
            startClient: start => this.startClientSession(start),
            notice: (level, text, stackOrNone) => this.notice(level, text, stackOrNone),
        });
        if (options.networkPlay !== undefined) followSavedNetworkConditions(options.networkPlay, this.networkPlay);
    }

    public get gameTarget(): GameTarget {
        return this.viewports.game.gameTarget;
    }

    public cellArea(): CellArea {
        return this.viewports.game.cellArea();
    }

    public showError(text: string): void {
        this.viewports.game.showError(text);
    }


    public async start(workerUrl: string): Promise<void> {
        const session = await this.startSession(workerUrl, this.viewports, VISIBLE);
        this.workerUrl = workerUrl;
        this.current = session;
        this.openUiViewOn(session);
        await this.options.shell.mount(this.editorSession(session));
        this.watchPlay(session);
        this.mounted = true;
        this.options.onReady();
        this.runQueuedReload();
    }

    public reload(build: WorkerBuild): void {
        if (this.stopped) return;
        if (!this.mounted || this.reloading) {
            this.queuedBuild = build;
            return;
        }
        void this.performReload(build);
    }

    public exit(): void {
        this.networkPlay.stopped();
        this.current?.exit();
    }

    private watchPlay(session: ProjectWorkerSession): void {
        this.stopWatchingPlay();
        this.stopWatchingPlay = session.events.onEvent(event => {
            if (isPlayStopped(event)) this.networkPlay.stopped();
        });
    }

    private async startClientSession(start: NetworkPlayClientStart<MessagePort, ClientViewSlot>): Promise<NetworkPlayClientWorld> {
        const viewport = this.options.viewportFor(this.gameTarget, start.slot.viewport, VISIBLE_VIEWPORT);
        let session: ProjectWorkerSession;
        try {
            session = await ProjectWorkerSession.start({
                workerUrl: this.workerUrl,
                viewports: {game: viewport, scenes: new Map()},
                gameContainer: start.slot.viewport,
                scenesShown: NO_SCENE_VIEWS,
                files: this.options.files,
                name: `${this.options.project.name} ${start.label}`,
                search: this.options.search,
                visibility: VISIBLE,
                onQuit: start.ended,
                network: {port: start.port, conditions: start.conditions},
            });
        } catch (error) {
            viewport.dispose();
            throw error;
        }
        const uninstallInput = installDomInput(start.slot.viewport, {sink: session.input, cellArea: () => viewport.cellArea()});
        return {
            client: session.client,
            events: session.events,
            setNetworkConditions: conditions => session.setNetworkConditions(conditions),
            dispose: () => {
                uninstallInput();
                session.dispose();
                viewport.dispose();
            },
        };
    }

    private gameViewShown(shown: boolean): void {
        this.gameShown = shown;
        this.viewports.game.setShown(shown);
    }

    private uiViewOpened(slot: UiViewSlot, shown: boolean): void {
        if (this.uiSlot !== undefined) return;
        this.uiSlot = {slot, shown};
        this.uiViewport = this.options.uiViewportFor(this.gameTarget, slot.viewport, VISIBLE_VIEWPORT);
        if (this.current !== undefined) this.openUiViewOn(this.current);
    }

    private uiViewShown(shown: boolean): void {
        const state = this.uiSlot;
        if (state === undefined) return;
        state.shown = shown;
        this.current?.setUiViewShown(shown);
    }

    private openUiViewOn(session: ProjectWorkerSession): void {
        const state = this.uiSlot, viewport = this.uiViewport;
        if (state !== undefined && viewport !== undefined) session.openUiView(viewport, state.shown);
    }

    private replaceUiViewport(gameTarget: GameTarget): void {
        const state = this.uiSlot;
        if (state === undefined) return;
        this.uiViewport?.dispose();
        this.uiViewport = this.options.uiViewportFor(gameTarget, state.slot.viewport, VISIBLE_VIEWPORT);
    }

    private sceneViewOpened(slot: SceneViewSlot, shown: boolean): void {
        if (this.sceneSlots.has(slot.view)) return;
        this.sceneSlots.set(slot.view, {slot, shown});
        const viewport = this.options.sceneViewportFor(this.gameTarget, slot.viewport, VISIBLE_VIEWPORT);
        this.viewports.scenes.set(slot.view, viewport);
        this.current?.openSceneView(slot.view, viewport, shown);
    }

    private sceneViewShown(view: SceneViewId, shown: boolean): void {
        const state = this.sceneSlots.get(view);
        if (state === undefined) return;
        state.shown = shown;
        this.current?.setSceneViewShown(view, shown);
    }

    private sceneViewClosed(view: SceneViewId): void {
        if (!this.sceneSlots.delete(view)) return;
        this.current?.closeSceneView(view);
        this.viewports.scenes.get(view)?.dispose();
        this.viewports.scenes.delete(view);
    }

    private scenesShown(): Map<SceneViewId, boolean> {
        return new Map([...this.sceneSlots].map(([view, state]) => [view, state.shown]));
    }

    private hiddenViewports(gameTarget: GameTarget): EditorViewports {
        const {viewportFor, sceneViewportFor} = this.options;
        const game = viewportFor(gameTarget, this.options.gameContainer, HIDDEN_VIEWPORT);
        game.setShown(this.gameShown);
        return {
            game,
            scenes: new Map([...this.sceneSlots].map(([view, state]) => [view, sceneViewportFor(gameTarget, state.slot.viewport, HIDDEN_VIEWPORT)])),
        };
    }

    private matchSceneViews(session: ProjectWorkerSession, viewports: EditorViewports): void {
        for (const view of session.sceneViewIds) {
            if (this.sceneSlots.has(view)) continue;
            session.closeSceneView(view);
            viewports.scenes.get(view)?.dispose();
            viewports.scenes.delete(view);
        }
        for (const [view, state] of this.sceneSlots) {
            let viewport = viewports.scenes.get(view);
            if (viewport === undefined) {
                viewport = this.options.sceneViewportFor(viewports.game.gameTarget, state.slot.viewport, VISIBLE_VIEWPORT);
                viewports.scenes.set(view, viewport);
            }
            session.openSceneView(view, viewport, state.shown);
            session.setSceneViewShown(view, state.shown);
        }
    }

    private async startSession(workerUrl: string, viewports: EditorViewports, visibility: SessionVisibility): Promise<ProjectWorkerSession> {
        this.stackMapper.addBundle(workerUrl);
        const session = await ProjectWorkerSession.start({
            workerUrl,
            viewports,
            gameContainer: this.options.gameContainer,
            scenesShown: this.scenesShown(),
            files: this.options.files,
            name: this.options.project.name,
            search: this.options.search,
            visibility,
            onQuit: () => {
                this.stopped = true;
                this.options.onStopped();
            },
            ...(this.options.gamepads === undefined ? {} : {gamepads: this.options.gamepads}),
        });
        return session;
    }

    private editorSession(session: ProjectWorkerSession): EditorSession {
        const {files, project, collaboration, role} = this.options;
        return editorSessionOf(session, {files, project, stackMapper: this.stackMapper}, {sceneFrames: session.sceneFrames, audio: session.audio, playSessions: this.networkPlay, collaboration, role});
    }

    private notice(level: EditorNoticeLevel, text: string, stack?: string): void {
        this.options.shell.notice(level, text, stack);
    }

    private async performReload(build: WorkerBuild): Promise<void> {
        const previous = this.current;
        if (previous === undefined) return;
        this.reloading = true;
        const previousViewports = this.viewports;
        const switching = !sameGameTarget(build.gameTarget, previousViewports.game.gameTarget);
        const viewports = switching ? this.hiddenViewports(build.gameTarget) : previousViewports;
        let next: ProjectWorkerSession | undefined;
        this.networkPlay.suspend();
        try {
            this.notice("info", switching ? `Switching to ${gameTargetLabelText(build.gameTarget)}...` : RELOADING_SUMMARY);
            const reloaded = await reloadIntoSession(previous.client, () => this.startSession(build.workerUrl, viewports, HIDDEN));
            next = reloaded.session;
            await this.options.shell.replaceSession(this.editorSession(next), reloaded.remap);
            previous.hide();
            next.show();
            this.current = next;
            this.workerUrl = build.workerUrl;
            this.watchPlay(next);
            this.matchSceneViews(next, viewports);
            previous.closeUiView();
            if (switching) this.replaceUiViewport(viewports.game.gameTarget);
            this.openUiViewOn(next);
            previous.dispose();
            if (switching) {
                this.viewports = viewports;
                disposeViewports(previousViewports);
                this.options.onTargetChanged(viewports.game.gameTarget);
            }
            const summary = switching ? switchedTargetSummary(viewports.game.gameTarget) : RELOADED_SUMMARY;
            for (const notice of reloadNotices(reloaded.imported.report, reloaded.imported.entities.length, summary)) this.notice(notice.level, notice.text);
        } catch (error) {
            if (next !== undefined && this.current !== next) next.dispose();
            if (viewports !== this.viewports) disposeViewports(viewports);
            const failure = switching ? `Switching to ${gameTargetLabelText(build.gameTarget)} failed` : RELOAD_FAILED_SUMMARY;
            this.notice("error", `${failure}, the previous game code keeps running: ${describeError(error)}`, errorFramesOf(error));
        } finally {
            this.reloading = false;
            void this.networkPlay.resume();
            this.runQueuedReload();
        }
    }

    private runQueuedReload(): void {
        const queued = this.queuedBuild;
        if (queued === undefined) return;
        this.queuedBuild = undefined;
        this.reload(queued);
    }
}

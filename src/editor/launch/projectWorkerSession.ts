import {connectWorldWorker} from "../../hosts/web/worldWorkerPage";
import type {WorldWorkerPage} from "../../hosts/web/worldWorkerPage";
import {requestedRasterWorkersFromQuery} from "../../hosts/web/pageQueryParameters";
import {createBrowserAudioContext, createWebAudioPageFeature} from "../../hosts/web/webAudioPageFeature";
import type {EditorViewInfo} from "../editorProtocol";
import {EditorClient, PROJECT_WORKER_REQUEST_TIMEOUT_MS} from "../model/editorClient";
import type {SceneFrameSource} from "../model/editorSession";
import {WorkerEditorEvents} from "../model/workerEditorEvents";
import type {ProjectFileSystem} from "../project/projectFileSystem";
import {serveProjectFiles} from "../project/projectFileServing";
import type {ProjectFileServing} from "../project/projectFileServing";
import {UI_VIEW_ID} from "../project/dockPanelIds";
import type {SceneViewId} from "../project/dockPanelIds";
import type {InputEventSink} from "../../engine/input/inputEvent";
import type {NetworkConditions} from "../../engine/network/networkConditions";
import type {EditorViewport, SceneViewport} from "./editorViewport";
import type {EditorSessionDisplay, SceneSessionDisplay, SessionDisplayEvents} from "./sessionDisplays";
import type {SessionGamepadRoute} from "./editorGamepads";
import {acceptNetworkPortMessage, joinNetworkSessionMessage, networkConditionsMessage} from "../model/networkSessionProtocol";
import {connectSceneView} from "./sceneViewConnection";
import type {SceneViewConnection} from "./sceneViewConnection";
import {SessionAudio} from "./sessionAudio";
import {terminalInputMessage} from "./terminalInputChannel";
import {SceneFrameListeners} from "../model/sceneFrameListeners";
import type {UiViewport} from "./uiViewport";

const MODULE_WORKER: WorkerOptions = {type: "module"};
const SCENE_VIEW_FAILURES_KEEP_THE_SESSION: SessionDisplayEvents = {failed: () => undefined};
const SCENE_VIEW_SHOWN = true;

export interface SessionVisibility {
    readonly visible: boolean;
}

export interface EditorViewports {
    readonly game: EditorViewport;
    readonly scenes: Map<SceneViewId, SceneViewport>;
}

export interface WorkerNetworkJoin {
    readonly port: MessagePort;
    readonly conditions: NetworkConditions;
}

export interface ProjectWorkerSessionOptions {
    readonly workerUrl: string;
    readonly viewports: EditorViewports;
    readonly gameContainer: HTMLElement;
    readonly scenesShown: ReadonlyMap<SceneViewId, boolean>;
    readonly files: ProjectFileSystem;
    readonly name: string;
    readonly search: string;
    readonly visibility: SessionVisibility;
    readonly onQuit: () => void;
    readonly gamepads?: SessionGamepadRoute;
    readonly network?: WorkerNetworkJoin;
}

interface SessionSceneView {
    readonly display: SceneSessionDisplay;
    readonly connection: SceneViewConnection;
}

interface SceneViewOpening {
    readonly worker: Worker;
    readonly name: string;
    readonly frames: SceneFrameListeners;
}

function openSessionSceneView(opening: SceneViewOpening, view: SceneViewId, viewport: SceneViewport, visible: boolean, shown: boolean): SessionSceneView {
    const display = viewport.sessionDisplay(visible, SCENE_VIEW_FAILURES_KEEP_THE_SESSION);
    return {display, connection: connectSceneView(display, opening.worker, {view, name: opening.name, shown, frameInfo: info => opening.frames.deliver(info)})};
}

function nothingToStop(): void {
}

function closeSessionSceneView(sceneView: SessionSceneView): void {
    sceneView.connection.close();
    sceneView.display.dispose();
}

export class ProjectWorkerSession {
    public readonly input: InputEventSink;
    private disposed = false;
    private uiView: SessionSceneView | undefined;

    private constructor(
        private readonly opening: SceneViewOpening,
        private visible: boolean,
        private readonly display: EditorSessionDisplay,
        private readonly sceneViews: Map<SceneViewId, SessionSceneView>,
        private readonly fileServing: ProjectFileServing,
        public readonly page: WorldWorkerPage,
        public readonly client: EditorClient,
        public readonly events: WorkerEditorEvents,
        public readonly audio: SessionAudio,
        viewport: EditorViewport,
    ) {
        this.input = viewport.sessionInput({events: page.input, terminalBytes: data => this.sendTerminalBytes(data)});
    }

    public get sceneFrames(): SceneFrameSource {
        return this.opening.frames;
    }

    public static start(options: ProjectWorkerSessionOptions): Promise<ProjectWorkerSession> {
        const worker = new Worker(options.workerUrl, MODULE_WORKER);
        const network = options.network;
        if (network !== undefined) worker.postMessage(joinNetworkSessionMessage(network.port, network.conditions), [network.port]);
        const events = new WorkerEditorEvents(worker);
        const opening: SceneViewOpening = {worker, name: options.name, frames: new SceneFrameListeners()};
        const fileServing = serveProjectFiles(worker, options.files);
        const audio = new SessionAudio(createWebAudioPageFeature(createBrowserAudioContext));
        return new Promise<ProjectWorkerSession>((resolve, reject) => {
            let settled = false;
            let session: ProjectWorkerSession | undefined;
            let stopGamepadRoute: () => void = nothingToStop;
            const fail = (text: string): void => {
                if (settled) return;
                settled = true;
                fileServing.dispose();
                audio.close();
                stopGamepadRoute();
                for (const sceneView of sceneViews.values()) sceneView.connection.close();
                worker.terminate();
                if (!options.visibility.visible) {
                    display.dispose();
                    for (const sceneView of sceneViews.values()) sceneView.display.dispose();
                }
                reject(new Error(text));
            };
            const sceneViews = new Map<SceneViewId, SessionSceneView>();
            for (const [view, viewport] of options.viewports.scenes) {
                sceneViews.set(view, openSessionSceneView(opening, view, viewport, options.visibility.visible, options.scenesShown.get(view) ?? SCENE_VIEW_SHOWN));
            }
            const display = options.viewports.game.sessionDisplay(options.visibility.visible, {
                failed: text => {
                    if (!settled) fail(text);
                    else session?.client.close();
                },
            });
            const page = connectWorldWorker(display, worker, {
                name: options.name,
                requestedRasterWorkers: requestedRasterWorkersFromQuery(options.search),
// The client is created on ready: requests sent before the worker attached the editor service are lost.
                onReady: () => {
                    if (settled) return;
                    settled = true;
                    session = new ProjectWorkerSession(opening, options.visibility.visible, display, sceneViews, fileServing, page, new EditorClient(worker, {timeoutMs: PROJECT_WORKER_REQUEST_TIMEOUT_MS}), events, audio, options.viewports.game);
                    resolve(session);
                },
                onQuit: () => {
                    session?.client.close();
                    options.onQuit();
                },
            });
            audio.install({container: options.gameContainer, page}, worker);
            stopGamepadRoute = options.gamepads?.route(page) ?? nothingToStop;
            page.onClose(() => {
                audio.close();
                stopGamepadRoute();
            });
        });
    }

    public get sceneViewIds(): SceneViewId[] {
        return [...this.sceneViews.keys()];
    }

    public show(): void {
        this.visible = true;
        for (const sceneView of this.sceneViews.values()) sceneView.display.show();
        this.uiView?.display.show();
        this.display.show();
    }

    public hide(): void {
        this.visible = false;
        for (const sceneView of this.sceneViews.values()) sceneView.display.hide();
        this.uiView?.display.hide();
        this.display.hide();
    }

    public openSceneView(view: SceneViewId, viewport: SceneViewport, shown: boolean): void {
        if (this.disposed || this.sceneViews.has(view)) return;
        this.sceneViews.set(view, openSessionSceneView(this.opening, view, viewport, this.visible, shown));
    }

    public closeSceneView(view: SceneViewId): void {
        const sceneView = this.sceneViews.get(view);
        if (sceneView === undefined) return;
        this.sceneViews.delete(view);
        closeSessionSceneView(sceneView);
    }

    public setSceneViewShown(view: SceneViewId, shown: boolean): void {
        this.sceneViews.get(view)?.connection.setShown(shown);
    }

    public openUiView(viewport: UiViewport, shown: boolean): void {
        if (this.disposed || this.uiView !== undefined) return;
        viewport.followGame(this.display);
        const display = viewport.sessionDisplay(this.visible, SCENE_VIEW_FAILURES_KEEP_THE_SESSION);
        const opening = this.opening;
        this.uiView = {display, connection: connectSceneView(display, opening.worker, {view: UI_VIEW_ID, name: opening.name, shown, frameInfo: info => opening.frames.deliver(info)})};
    }

    public setUiViewShown(shown: boolean): void {
        this.uiView?.connection.setShown(shown);
    }

    public closeUiView(): void {
        const uiView = this.uiView;
        this.uiView = undefined;
        if (uiView !== undefined) closeSessionSceneView(uiView);
    }

    public exit(): void {
        this.page.exit();
    }

    public acceptNetworkPort(port: MessagePort): void {
        if (this.disposed) port.close();
        else this.opening.worker.postMessage(acceptNetworkPortMessage(port), [port]);
    }

    public setNetworkConditions(conditions: NetworkConditions): void {
        if (!this.disposed) this.opening.worker.postMessage(networkConditionsMessage(conditions));
    }

    private sendTerminalBytes(data: string): void {
        if (!this.disposed) this.opening.worker.postMessage(terminalInputMessage(data));
    }

    public dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.client.close();
        this.fileServing.dispose();
        for (const sceneView of this.sceneViews.values()) closeSessionSceneView(sceneView);
        this.sceneViews.clear();
        this.closeUiView();
        this.page.close();
        this.display.dispose();
    }
}

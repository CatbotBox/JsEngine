import type {InputEvent} from "../../engine/input/inputEvent";
import {serveFetchRelay} from "../project/fetchRelayServing";
import type {FetchRelayServing, RelayableFetch} from "../project/fetchRelayServing";
import type {ProjectFileSystem} from "../project/projectFileSystem";
import {serveProjectFiles} from "../project/projectFileServing";
import type {ProjectFileServing} from "../project/projectFileServing";
import {EditorClient, PROJECT_WORKER_REQUEST_TIMEOUT_MS} from "./editorClient";
import {WorkerEditorEvents} from "./workerEditorEvents";
import {inputEventsMessage, screenUnitMessageOf} from "./projectWorldInputMessages";
import {initCellsOrPixelsWorld, initGpuWorld, projectWorldFrameOf, worldMessageFieldsOf} from "./projectWorldMessages";
import type {ProjectWorldCanvasFactory} from "./projectWorldMessages";
import type {ProjectScreenUnit, ProjectWorldFrame, ProjectWorldFrames} from "./projectWorldFrames";
import type {ProjectWorker, ProjectWorkerFactory} from "./projectWorker";
import {ProjectWorldTextInput} from "./projectWorldTextInput";
import type {SceneViewPort} from "./sceneViewLink";

export interface ProjectWorldWorkerStart {
    readonly workerUrl: string;
    readonly files: ProjectFileSystem;
    readonly fetch: RelayableFetch;
    readonly frames: ProjectWorldFrames;
    readonly spawnWorker: ProjectWorkerFactory;
    readonly createCanvas: ProjectWorldCanvasFactory;
    readonly launchQuery?: string;
    readonly onFrame: (world: ProjectWorldWorker, frame: ProjectWorldFrame) => void;
    readonly onFailed: (world: ProjectWorldWorker, text: string) => void;
}

const RESIZE_MESSAGE_TYPE = "resize";
const READY_MESSAGE_TYPE = "ready";
const ERROR_MESSAGE_TYPE = "error";
const QUIT_MESSAGE_TYPE = "quit";
const QUIT_TEXT = "the game quit";
const WORKER_FAILED_TEXT = "the editor worker failed";

type WorkerMessageListener = (event: {readonly data: unknown}) => void;

export class ProjectWorldWorker {
    public readonly sceneViewPort: SceneViewPort;
    private disposed = false;
    private readonly sceneViewListeners = new Set<WorkerMessageListener>();

    private constructor(
        private readonly worker: ProjectWorker,
        private readonly fileServing: ProjectFileServing,
        private readonly fetchRelay: FetchRelayServing,
        private readonly stopResizing: () => void,
        public readonly client: EditorClient,
        public readonly events: WorkerEditorEvents,
        public readonly textInput: ProjectWorldTextInput,
    ) {
        this.sceneViewPort = {
            postMessage: (message, transfer) => {
                if (!this.disposed) worker.postMessage(message, transfer);
            },
            addEventListener: (_type, listener) => this.sceneViewListeners.add(listener),
            removeEventListener: (_type, listener) => this.sceneViewListeners.delete(listener),
        };
    }

    public static start(start: ProjectWorldWorkerStart): Promise<ProjectWorldWorker> {
        const worker = start.spawnWorker(start.workerUrl);
        const events = new WorkerEditorEvents(worker);
        const fileServing = serveProjectFiles(worker, start.files);
        const fetchRelay = serveFetchRelay(worker, start.fetch);
        const textInput = new ProjectWorldTextInput();
        let world: ProjectWorldWorker | undefined, bitmapScreenUnit: ProjectScreenUnit | undefined;
        let stopped = false;
        const post = (message: unknown, transfer: Transferable[] = []): void => {
            if (!stopped && world?.disposed !== true) worker.postMessage(message, transfer);
        };
        if (start.frames.backend === "gpu") initGpuWorld(worker, start.frames.surface, start.createCanvas, start.launchQuery);
        else initCellsOrPixelsWorld(worker, start.frames.surface, start.launchQuery);
        const stopResizing = start.frames.onResize(surface => post({type: RESIZE_MESSAGE_TYPE, surface}));
        return new Promise<ProjectWorldWorker>((resolve, reject) => {
            const fail = (text: string): void => {
                if (world !== undefined) {
                    if (!world.disposed) start.onFailed(world, text);
                    return;
                }
                if (stopped) return;
                stopped = true;
                stopResizing();
                fileServing.dispose();
                fetchRelay.dispose();
                worker.terminate();
                reject(new Error(text));
            };
            worker.addEventListener("message", event => {
                if (world !== undefined && !world.disposed) for (const listener of [...world.sceneViewListeners]) listener(event);
                const screenUnit = screenUnitMessageOf(event.data);
                if (screenUnit !== undefined) bitmapScreenUnit = screenUnit;
                if (textInput.receive(event.data)) return;
                const frame = projectWorldFrameOf(event.data, post, bitmapScreenUnit);
                if (frame !== undefined) {
                    if (world === undefined || world.disposed) frame.release();
                    else start.onFrame(world, frame);
                    return;
                }
                const fields = worldMessageFieldsOf(event.data);
                if (fields.type === READY_MESSAGE_TYPE && world === undefined && !stopped) {
                    world = new ProjectWorldWorker(worker, fileServing, fetchRelay, stopResizing, new EditorClient(worker, {timeoutMs: PROJECT_WORKER_REQUEST_TIMEOUT_MS}), events, textInput);
                    resolve(world);
                } else if (fields.type === ERROR_MESSAGE_TYPE || fields.type === QUIT_MESSAGE_TYPE) {
                    fail(fields.type === QUIT_MESSAGE_TYPE ? QUIT_TEXT : String(fields.message));
                }
            });
            worker.addEventListener("error", event => fail(event.message ?? WORKER_FAILED_TEXT));
        });
    }

    public sendInput(events: readonly InputEvent[]): void {
        if (!this.disposed && events.length > 0) this.worker.postMessage(inputEventsMessage(events));
    }

    public dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.stopResizing();
        this.sceneViewListeners.clear();
        this.client.close();
        this.fileServing.dispose();
        this.fetchRelay.dispose();
        this.worker.terminate();
    }
}

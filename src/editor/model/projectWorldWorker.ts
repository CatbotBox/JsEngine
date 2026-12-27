import type {HostedWorker, HostedWorkerFailureListener} from "../../engine/hostedWorlds/hostedWorld";
import type {HostCommandScope} from "../../engine/hostCommands/hostCommandScope";
import type {InputEvent} from "../../engine/input/inputEvent";
import type {NetworkConditions} from "../../engine/network/networkConditions";
import type {TaskRunMode} from "../../engine/tasks/runOptions";
import type {EditorRequest, EditorResultOf} from "../editorProtocol";
import {serveFetchRelay} from "../project/fetchRelayServing";
import type {FetchRelayServing, RelayableFetch} from "../project/fetchRelayServing";
import type {ProjectFileSystem} from "../project/projectFileSystem";
import {serveProjectFiles} from "../project/projectFileServing";
import type {ProjectFileServing} from "../project/projectFileServing";
import {GameHosting} from "./gameHosting";
import type {GameHostingOptions} from "./gameHosting";
import {passFramesFromPlayers, serveWorldToPlayers} from "./servedPlayers";
import type {ServedPlayers} from "./servedPlayers";
import {EditorClient, PROJECT_WORKER_REQUEST_TIMEOUT_MS} from "./editorClient";
import {acceptNetworkPortMessage, joinNetworkSessionMessage, networkConditionsMessage} from "./networkSessionProtocol";
import {WorkerEditorEvents} from "./workerEditorEvents";
import {inputEventsMessage, screenUnitMessageOf} from "./projectWorldInputMessages";
import {hostCommandBatchOf, hostReplyMessage, initCellsOrPixelsWorld, initGpuWorld, projectWorldFrameOf, TRIGGER_MESSAGE, worldMessageFieldsOf} from "./projectWorldMessages";
import type {ProjectWorldCanvasFactory} from "./projectWorldMessages";
import type {ProjectScreenUnit, ProjectWorldFrame, ProjectWorldFrames} from "./projectWorldFrames";
import type {ProjectWorker, ProjectWorkerFactory} from "./projectWorker";
import {ProjectWorldTextInput} from "./projectWorldTextInput";
import {RunningSystemReader} from "./runningSystem";
import type {SceneViewPort} from "./sceneViewLink";
import {pulseIdOf, pulseMessage} from "./worldPulseMessages";

export interface ProjectWorldNetworkJoin {
    readonly port: MessagePort;
    readonly conditions: NetworkConditions;
}

export interface ProjectWorldWorkerStart {
    readonly workerUrl: string;
    readonly files: ProjectFileSystem;
    readonly fetch: RelayableFetch;
    readonly frames: ProjectWorldFrames;
    readonly spawnWorker: ProjectWorkerFactory;
    readonly createCanvas: ProjectWorldCanvasFactory;
    readonly runMode: TaskRunMode;
    readonly launchQuery?: string;
    readonly requestTimeoutMs?: number;
    readonly network?: ProjectWorldNetworkJoin;
    readonly hosting?: GameHostingOptions;
    readonly players?: ServedPlayers;
    readonly givenUp?: AbortSignal;
    readonly openHostCommandScope?: () => HostCommandScope;
    readonly onFrame: (world: ProjectWorldWorker, frame: ProjectWorldFrame) => void;
    readonly onFailed: (world: ProjectWorldWorker, text: string) => void;
    readonly onGraphicsLost?: (world: ProjectWorldWorker, text: string) => void;
}

export const PROJECT_WORLD_QUIT_TEXT = "the game quit";

const RESIZE_MESSAGE_TYPE = "resize";
const READY_MESSAGE_TYPE = "ready";
const ERROR_MESSAGE_TYPE = "error";
const QUIT_MESSAGE_TYPE = "quit";
const GRAPHICS_UNAVAILABLE_MESSAGE_TYPE = "gpuUnavailable";
const GRAPHICS_LOST_MESSAGE_TYPE = "gpuDeviceLost";
export const PIXELS_TARGET_ADVICE = "choose a Pixels target in the toolbar to run it without WebGPU";
const WORKER_FAILED_TEXT = "the editor worker failed";
const WORKER_ENDED_TEXT = "the game code ended its own worker";
const START_GIVEN_UP_TEXT = "the start was given up";

type WorkerMessageListener = (event: {readonly data: unknown}) => void;
type FrameListener = () => void;
type PulseListener = (pulse: number) => void;

export class ProjectWorldWorker implements HostedWorker {
    public readonly sceneViewPort: SceneViewPort;
    private disposed = false;
    private readonly sceneViewListeners = new Set<WorkerMessageListener>();
    private readonly frameListeners = new Set<FrameListener>();
    private readonly failureListeners = new Set<HostedWorkerFailureListener>();
    private readonly pulseListeners = new Set<PulseListener>();

    private constructor(
        public readonly workerUrl: string,
        private readonly worker: ProjectWorker,
        private readonly fileServing: ProjectFileServing,
        private readonly fetchRelay: FetchRelayServing,
        private readonly stopResizing: () => void,
        private readonly hostingOrNone: GameHosting | undefined,
        private readonly hostCommandsOrNone: HostCommandScope | undefined,
        public readonly client: EditorClient,
        public readonly events: WorkerEditorEvents,
        public readonly textInput: ProjectWorldTextInput,
        public readonly runningSystem: RunningSystemReader,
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
        const network = start.network;
        if (network !== undefined) worker.postMessage(joinNetworkSessionMessage(network.port, network.conditions), [network.port]);
        if (start.players !== undefined) serveWorldToPlayers(worker, start.players);
        const hosting = start.hosting === undefined ? undefined : new GameHosting(worker, start.hosting);
        const events = new WorkerEditorEvents(worker);
        const fileServing = serveProjectFiles(worker, start.files);
        const fetchRelay = serveFetchRelay(worker, start.fetch);
        const textInput = new ProjectWorldTextInput();
        const runningSystem = new RunningSystemReader();
        const hostCommands = start.openHostCommandScope?.();
        let world: ProjectWorldWorker | undefined, bitmapScreenUnit: ProjectScreenUnit | undefined;
        let stopped = false;
        const post = (message: unknown, transfer: Transferable[] = []): void => {
            if (!stopped && world?.disposed !== true) worker.postMessage(message, transfer);
        };
        if (start.frames.backend === "gpu") initGpuWorld(worker, start.frames.surface, start.createCanvas, start.runMode, start.launchQuery);
        else initCellsOrPixelsWorld(worker, start.frames.surface, start.runMode, start.launchQuery);
        hostCommands?.onReply(reply => post(hostReplyMessage(reply)));
        const stopResizing = start.frames.onResize(surface => post({type: RESIZE_MESSAGE_TYPE, surface}));
        return new Promise<ProjectWorldWorker>((resolve, reject) => {
            const fail = (text: string): void => {
                if (world !== undefined) {
                    if (!world.disposed) {
                        world.failed(text);
                        start.onFailed(world, text);
                    }
                    return;
                }
                if (stopped) return;
                stopped = true;
                stopResizing();
                hosting?.stop();
                hostCommands?.close();
                fileServing.dispose();
                fetchRelay.dispose();
                worker.terminate();
                reject(new Error(text));
            };
            const graphicsLost = (text: string): void => {
                if (world === undefined || start.onGraphicsLost === undefined) fail(text);
                else if (!world.disposed) start.onGraphicsLost(world, text);
            };
            worker.addEventListener("message", event => {
                if (world !== undefined && !world.disposed) for (const listener of [...world.sceneViewListeners]) listener(event);
                const screenUnit = screenUnitMessageOf(event.data);
                if (screenUnit !== undefined) bitmapScreenUnit = screenUnit;
                if (textInput.receive(event.data) || runningSystem.receive(event.data)) return;
                const pulse = pulseIdOf(event.data);
                if (pulse !== undefined) {
                    world?.pulseAnswered(pulse);
                    return;
                }
                const commands = hostCommandBatchOf(event.data);
                if (commands !== undefined) {
                    hostCommands?.play(commands);
                    return;
                }
                const frame = projectWorldFrameOf(event.data, post, bitmapScreenUnit);
                if (frame !== undefined) {
                    if (world === undefined || world.disposed) {
                        frame.release();
                    } else {
                        start.onFrame(world, frame);
                        world.frameArrived();
                    }
                    return;
                }
                const fields = worldMessageFieldsOf(event.data);
                if (fields.type === READY_MESSAGE_TYPE && world === undefined && !stopped) {
                    world = new ProjectWorldWorker(start.workerUrl, worker, fileServing, fetchRelay, stopResizing, hosting, hostCommands, new EditorClient(worker, {timeoutMs: start.requestTimeoutMs ?? PROJECT_WORKER_REQUEST_TIMEOUT_MS, onRequest: request => hosting?.follow(request)}), events, textInput, runningSystem);
                    resolve(world);
                } else if (fields.type === GRAPHICS_LOST_MESSAGE_TYPE) {
                    graphicsLost(String(fields.message));
                } else if (fields.type === QUIT_MESSAGE_TYPE) {
                    fail(PROJECT_WORLD_QUIT_TEXT);
                } else if (fields.type === GRAPHICS_UNAVAILABLE_MESSAGE_TYPE) {
                    fail(`${String(fields.message)}; ${PIXELS_TARGET_ADVICE}`);
                } else if (fields.type === ERROR_MESSAGE_TYPE) {
                    fail(String(fields.message));
                }
            });
            worker.addEventListener("error", event => fail(event.message ?? WORKER_FAILED_TEXT));
            worker.addEventListener("close", () => fail(WORKER_ENDED_TEXT));
            start.givenUp?.addEventListener("abort", () => {
                if (world === undefined) fail(START_GIVEN_UP_TEXT);
            });
        });
    }

    public onFrame(listener: FrameListener): () => void {
        const entry: FrameListener = () => listener();
        this.frameListeners.add(entry);
        return () => {
            this.frameListeners.delete(entry);
        };
    }

    public onFailed(listener: HostedWorkerFailureListener): () => void {
        const entry: HostedWorkerFailureListener = error => listener(error);
        this.failureListeners.add(entry);
        return () => {
            this.failureListeners.delete(entry);
        };
    }

    public onPulseAnswered(listener: PulseListener): void {
        this.pulseListeners.add(listener);
    }

    public askForPulse(pulse: number): void {
        if (!this.disposed) this.worker.postMessage(pulseMessage(pulse));
    }

    public trigger(): void {
        if (!this.disposed) this.worker.postMessage(TRIGGER_MESSAGE);
    }

    public stop(): void {
        this.dispose();
    }

    public sendInput(events: readonly InputEvent[]): void {
        if (!this.disposed && events.length > 0) this.worker.postMessage(inputEventsMessage(events));
    }

    public request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>> {
        return this.client.request(request);
    }

    public acceptNetworkPort(port: MessagePort): void {
        if (this.disposed) port.close();
        else this.worker.postMessage(acceptNetworkPortMessage(port), [port]);
    }

    public passFromPlayers(frames: Uint8Array[]): void {
        if (!this.disposed) passFramesFromPlayers(this.worker, frames);
    }

    public setNetworkConditions(conditions: NetworkConditions): void {
        if (!this.disposed) this.worker.postMessage(networkConditionsMessage(conditions));
    }

    public dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.stopResizing();
        this.hostingOrNone?.stop();
        this.hostCommandsOrNone?.close();
        this.sceneViewListeners.clear();
        this.frameListeners.clear();
        this.failureListeners.clear();
        this.pulseListeners.clear();
        this.client.close();
        this.fileServing.dispose();
        this.fetchRelay.dispose();
        this.worker.terminate();
    }

    private frameArrived(): void {
        for (const listener of [...this.frameListeners]) listener();
    }

    private pulseAnswered(pulse: number): void {
        for (const listener of [...this.pulseListeners]) listener(pulse);
    }

    private failed(text: string): void {
        const error = new Error(text);
        for (const listener of [...this.failureListeners]) listener(error);
    }
}

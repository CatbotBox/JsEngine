import type {HttpFetch, HttpRequestInit, HttpResponseLike} from "../project/httpFetch";
import type {StreamingFetch, StreamingResponse, StreamReaderLike} from "../project/serverEvents";
import {framesToPlayersOf} from "./hostedGameMessages";
import {carriesProjectWorldFrame, hostCommandBatchOf} from "./projectWorldMessages";
import type {ProjectWorker} from "./projectWorker";
import type {ProjectWorldHost} from "./projectWorldSession";
import {RepeatedEditorAnswers} from "./repeatedEditorAnswers";
import {sceneViewWorkerFieldsOf} from "./sceneViewMessages";
import {pulseIdOf} from "./worldPulseMessages";

type Wake = () => void;
type HostResponse = HttpResponseLike & StreamingResponse;

const NO_FRAME_INFO = "";

function waking<T>(promise: Promise<T>, wake: Wake): Promise<T> {
    return promise.finally(wake);
}

interface CancellableReader extends StreamReaderLike {
    cancel?(): Promise<void>;
}

function wakingReader(reader: CancellableReader, wake: Wake): CancellableReader {
    const read = (): ReturnType<StreamReaderLike["read"]> => waking(reader.read(), wake);
    return reader.cancel === undefined ? {read} : {read, cancel: () => reader.cancel!()};
}

function wakingResponse(response: HostResponse, wake: Wake): HostResponse {
    const body = response.body;
    return {
        ok: response.ok,
        status: response.status,
        text: () => waking(response.text(), wake),
        arrayBuffer: () => waking(response.arrayBuffer(), wake),
        body: body === null || body === undefined ? null : {getReader: () => wakingReader(body.getReader(), wake)},
    };
}

function wakingFetch(fetch: HttpFetch & StreamingFetch, wake: Wake): HttpFetch & StreamingFetch {
    const fetchResponse = fetch as (url: string, init?: HttpRequestInit) => Promise<HostResponse>;
    const wrapped = (url: string, init?: HttpRequestInit): Promise<HostResponse> =>
        waking(fetchResponse(url, init), wake).then(response => wakingResponse(response, wake));
    return wrapped as HttpFetch & StreamingFetch;
}

function frameInfoKeyOf(info: unknown): string {
    return info === undefined ? NO_FRAME_INFO : JSON.stringify({...info, presentedFrames: undefined});
}

class WakingProjectWorker implements ProjectWorker {
    private readonly _frameInfoKeys = new Map<string, string>();
    private readonly _editorAnswers = new RepeatedEditorAnswers();

    public constructor(private readonly worker: ProjectWorker, wake: Wake) {
        worker.addEventListener("message", event => {
            if (this.wakesFor(event.data)) wake();
        });
        worker.addEventListener("error", wake);
        worker.addEventListener("close", wake);
    }

    public postMessage(message: unknown, transfer?: Transferable[]): void {
        this._editorAnswers.sent(message);
        if (transfer === undefined) this.worker.postMessage(message);
        else this.worker.postMessage(message, transfer);
    }

    public addEventListener(type: "message", listener: (event: {readonly data: unknown}) => void): void;
    public addEventListener(type: "error", listener: (event: {readonly message?: string}) => void): void;
    public addEventListener(type: "close", listener: () => void): void;
    public addEventListener(type: "message" | "error" | "close", listener: (event: never) => void): void {
        if (type === "message") this.worker.addEventListener(type, listener as (event: {readonly data: unknown}) => void);
        else if (type === "close") this.worker.addEventListener(type, listener as () => void);
        else this.worker.addEventListener(type, listener as (event: {readonly message?: string}) => void);
    }

    public terminate(): void {
        this.worker.terminate();
    }

    private wakesFor(data: unknown): boolean {
        if (carriesProjectWorldFrame(data) || hostCommandBatchOf(data) !== undefined || pulseIdOf(data) !== undefined || framesToPlayersOf(data) !== undefined || this._editorAnswers.repeatsLastAnswer(data)) return false;
        const sceneView = sceneViewWorkerFieldsOf(data);
        if (sceneView === undefined || sceneView.kind === "error") return true;
        const key = frameInfoKeyOf(sceneView.info);
        if (this._frameInfoKeys.get(sceneView.view) === key) return false;
        this._frameInfoKeys.set(sceneView.view, key);
        return true;
    }
}

export function wakingProjectWorldHost(host: ProjectWorldHost, wake: Wake): ProjectWorldHost {
    return {
        ...host,
        wake,
        fetch: wakingFetch(host.fetch, wake),
        quietFetch: host.fetch,
        spawnWorker: url => new WakingProjectWorker(host.spawnWorker(url), wake),
    };
}

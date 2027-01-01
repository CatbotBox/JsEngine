import {adoptStackFrames} from "../../engine/debugging/errorStack";
import {EDITOR_MESSAGE_TYPE} from "../editorProtocol";
import {isEditorResponseMessage} from "../editorProtocolGuards";
import type {EditorOp, EditorRequest, EditorRequestMessage, EditorResult, EditorResultOf} from "../editorProtocol";
import {isLongOp, isReadOnlyOp} from "./requestKinds";

export interface EditorChannel {
    postMessage(message: EditorRequestMessage): void;
    addEventListener(type: "message", listener: (event: {readonly data: unknown}) => void): void;
}

export interface EditorClientOptions {
    readonly timeoutMs?: number;
    readonly now?: () => number;
    readonly onRequest?: (request: EditorRequest) => void;
}

export const DEFAULT_EDITOR_REQUEST_TIMEOUT_MS = 10_000;
export const PROJECT_WORKER_REQUEST_TIMEOUT_MS = 60_000;

export const LONG_REQUEST_AFTERMATH_MS = 3_000;

const FIRST_REQUEST_ID = 1;
const NEVER_MS = -Infinity;

export class EditorRequestTimeoutError extends Error {
    public override readonly name = "EditorRequestTimeoutError";

    public constructor(public readonly op: EditorOp, public readonly timeoutMs: number) {
        super(`The world did not answer the editor request "${op}" within ${timeoutMs} ms`);
    }
}

export class EditorRequestError extends Error {
    public override readonly name = "EditorRequestError";

    public constructor(public readonly op: EditorOp, private readonly reason: string, private readonly worldStack?: string) {
        super(`Editor request "${op}" failed: ${reason}`);
        adoptStackFrames(this, worldStack);
    }

    public explaining(failedAction: string): Error {
        return adoptStackFrames(new Error(`${failedAction}: ${this.reason}`), this.worldStack);
    }
}

export class EditorClientClosedError extends Error {
    public override readonly name = "EditorClientClosedError";

    public constructor(public readonly op: EditorOp) {
        super(`Editor request "${op}" was abandoned because the editor client closed`);
    }
}

interface PendingRequest {
    readonly op: EditorOp;
    readonly timer: ReturnType<typeof setTimeout>;
    resolve(result: EditorResult): void;
    reject(error: Error): void;
}

export class EditorClient {
    private nextRequestId = FIRST_REQUEST_ID;
    private closed = false;
    private changes = 0;
    private longRequestEndedMs = NEVER_MS;
    private readonly pending = new Map<number, PendingRequest>();
    private readonly timeoutMs: number;
    private readonly now: () => number;
    private readonly onRequest: ((request: EditorRequest) => void) | undefined;

    public constructor(private readonly channel: EditorChannel, options: EditorClientOptions = {}) {
        this.timeoutMs = options.timeoutMs ?? DEFAULT_EDITOR_REQUEST_TIMEOUT_MS;
        this.now = options.now ?? (() => performance.now());
        this.onRequest = options.onRequest;
        channel.addEventListener("message", event => this.receive(event.data));
    }

    public get pendingCount(): number {
        return this.pending.size;
    }

    public get changesRequested(): number {
        return this.changes;
    }

    public get busyWithLongRequest(): boolean {
        if (this.now() - this.longRequestEndedMs < LONG_REQUEST_AFTERMATH_MS) return true;
        for (const {op} of this.pending.values()) if (isLongOp(op)) return true;
        return false;
    }

    public request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>> {
        const op = request.op;
        if (this.closed) return Promise.reject(new EditorClientClosedError(op));
        if (!isReadOnlyOp(op)) this.changes++;
        this.onRequest?.(request);
        const requestId = this.nextRequestId++;
        return new Promise<EditorResultOf<R>>((resolve, reject) => {
            const timer = setTimeout(() => {
                this.pending.delete(requestId);
                reject(new EditorRequestTimeoutError(op, this.timeoutMs));
            }, this.timeoutMs);
            this.pending.set(requestId, {op, timer, resolve: result => resolve(result as EditorResultOf<R>), reject});
            try {
                this.channel.postMessage({type: EDITOR_MESSAGE_TYPE, requestId, request});
            } catch (error) {
                clearTimeout(timer);
                this.pending.delete(requestId);
                reject(error instanceof Error ? error : new Error(String(error)));
            }
        });
    }

    public close(): void {
        this.closed = true;
        for (const pending of this.pending.values()) {
            clearTimeout(pending.timer);
            pending.reject(new EditorClientClosedError(pending.op));
        }
        this.pending.clear();
    }

    private receive(data: unknown): void {
        if (!isEditorResponseMessage(data)) return;
        const pending = this.pending.get(data.requestId);
        if (pending === undefined) return;
        this.pending.delete(data.requestId);
        clearTimeout(pending.timer);
        if (isLongOp(pending.op)) this.longRequestEndedMs = this.now();
        if (data.ok) pending.resolve(data.result);
        else pending.reject(new EditorRequestError(pending.op, data.error, data.stack));
    }
}

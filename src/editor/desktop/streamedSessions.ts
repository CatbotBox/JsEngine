import {randomBytes} from "crypto";
import {NetworkCloseReason} from "../../engine/network/networkCloseReason";
import type {NetworkTransportAcceptor, NetworkTransportConnection, NetworkTransportHandlers} from "../../engine/network";
import {MAX_COLLAB_MESSAGE_BYTES} from "../project/collabProtocol";
import {streamedFrame} from "../project/streamedFrames";
import {HttpError} from "./httpError";
import {requestBytesWithin} from "./requestBodies";

export const UNKNOWN_SESSION_MEMBER = "unknown collaboration session member; join the session again";
export const MAX_UNREAD_SESSION_BYTES = 4 * MAX_COLLAB_MESSAGE_BYTES;

const MEMBER_KEY_BYTES = 16;
const HTTP_NOT_FOUND = 404;
const STREAM_HEADERS: Readonly<Record<string, string>> = {"Content-Type": "application/octet-stream", "Cache-Control": "no-cache, no-store"};
const LEFT = "the member left the session";
const STREAM_CANCELLED = "nobody reads the member's stream any more";

class StreamedMember implements NetworkTransportConnection {
    public readonly stream: ReadableStream<Uint8Array>;
    private controller!: ReadableStreamDefaultController<Uint8Array>;
    private handlers: NetworkTransportHandlers | undefined;
    private finished = false;

    public constructor(public readonly projectId: string, private readonly maxUnreadBytes: number, private readonly gone: () => void) {
        this.stream = new ReadableStream<Uint8Array>({
            start: controller => {
                this.controller = controller;
            },
            cancel: () => this.lost(NetworkCloseReason.TransportError, STREAM_CANCELLED),
        }, {highWaterMark: maxUnreadBytes, size: chunk => chunk!.length});
    }

    public open(key: string, accept: NetworkTransportAcceptor): void {
        this.controller.enqueue(streamedFrame(new TextEncoder().encode(key)));
        this.handlers = accept(this);
        if (!this.finished) this.handlers.opened();
    }

    public send(message: Uint8Array): void {
        if (this.finished) return;
        const frame = streamedFrame(message);
        if (frame.length <= (this.controller.desiredSize ?? 0)) {
            this.controller.enqueue(frame);
            return;
        }
        const detail = `the other side reads too slowly: more than ${this.maxUnreadBytes} bytes wait for it`;
        this.controller.error(new Error(detail));
        this.lost(NetworkCloseReason.TransportError, detail);
    }

    public close(): void {
        if (this.finished) return;
        this.finish();
        this.controller.close();
    }

    public receive(message: Uint8Array): void {
        if (this.finished) return;
        if (message.length > 0) {
            this.handlers?.received(message);
            return;
        }
        this.lost(NetworkCloseReason.ClosedByPeer, LEFT);
        this.controller.close();
    }

    public lost(reason: NetworkCloseReason, detail: string): void {
        if (this.finished) return;
        this.finish();
        this.handlers?.closed(reason, detail);
    }

    private finish(): void {
        this.finished = true;
        this.gone();
    }
}

export class StreamedSessions {
    private readonly members = new Map<string, StreamedMember>();

    public constructor(private readonly maxUnreadBytes: number = MAX_UNREAD_SESSION_BYTES) {
    }

    public get memberCount(): number {
        return this.members.size;
    }

    public open(projectId: string, request: Request, accept: NetworkTransportAcceptor, headers: Readonly<Record<string, string>>): Response {
        const key = randomBytes(MEMBER_KEY_BYTES).toString("hex");
        const member = new StreamedMember(projectId, this.maxUnreadBytes, () => this.members.delete(key));
        this.members.set(key, member);
        request.signal.addEventListener("abort", () => member.lost(NetworkCloseReason.TransportError, STREAM_CANCELLED));
        member.open(key, accept);
        return new Response(member.stream, {headers: {...headers, ...STREAM_HEADERS}});
    }

    public async deliver(projectId: string, keyOrNone: string | null, request: Request): Promise<void> {
        const member = keyOrNone === null ? undefined : this.members.get(keyOrNone);
        if (member === undefined || member.projectId !== projectId) throw new HttpError(HTTP_NOT_FOUND, UNKNOWN_SESSION_MEMBER);
        member.receive(await requestBytesWithin(request, {maxBytes: MAX_COLLAB_MESSAGE_BYTES}));
    }
}

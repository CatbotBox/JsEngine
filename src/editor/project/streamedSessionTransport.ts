import {NetworkCloseReason} from "../../engine/network/networkCloseReason";
import type {NetworkClientTransport, NetworkTransportConnection, NetworkTransportHandlers} from "../../engine/network";
import {errorText} from "../../engine/debugging/errorText";
import {MAX_COLLAB_MESSAGE_BYTES} from "./collabProtocol";
import type {HttpFetch} from "./httpFetch";
import type {StreamingFetch} from "./serverEvents";
import {STREAMED_MEMBER_QUERY_PARAMETER, StreamedFrameReader} from "./streamedFrames";

export type SessionFetch = HttpFetch & StreamingFetch;

export const STREAM_ENDED = "the project server ended the session's stream";
export const STREAM_BROKE = "the session's stream broke off";

const RELATIVE_URL_BASE = "http://relative.invalid";
const BINARY_HEADERS: Readonly<Record<string, string>> = {"Content-Type": "application/octet-stream"};
const NO_STORE: RequestCache = "no-store";
const POST_METHOD = "POST";
const HTTP_PAYLOAD_TOO_LARGE = 413;
const LEAVING = new Uint8Array(0);

function withQueryParameter(url: string, name: string, value: string): string {
    const parsed = new URL(url, RELATIVE_URL_BASE);
    parsed.searchParams.set(name, value);
    return parsed.origin === RELATIVE_URL_BASE ? `${parsed.pathname}${parsed.search}` : parsed.href;
}

class StreamedSessionConnection implements NetworkTransportConnection {
    private readonly abort = new AbortController();
    private readonly frames = new StreamedFrameReader(MAX_COLLAB_MESSAGE_BYTES);
    private memberUrl: string | undefined;
    private sending: Promise<void> = Promise.resolve();
    private finished = false;

    public constructor(private readonly fetch: SessionFetch, private readonly url: string, private readonly handlers: NetworkTransportHandlers) {
        void this.read().catch(error => this.report(NetworkCloseReason.TransportError, `${STREAM_BROKE}: ${errorText(error)}`));
    }

    public send(message: Uint8Array): void {
        if (!this.finished) this.post(message);
    }

    public close(): void {
        if (this.finished) return;
        this.finished = true;
        this.post(LEAVING);
        void this.sending.then(() => this.abort.abort());
    }

    private async read(): Promise<void> {
        const streaming: StreamingFetch = this.fetch;
        const response = await streaming(this.url, {signal: this.abort.signal, cache: NO_STORE});
        if (!response.ok || response.body === null) {
            this.report(NetworkCloseReason.Refused, `${this.url}: HTTP ${response.status}`);
            return;
        }
        const reader = response.body.getReader();
        for (;;) {
            const {done, value} = await reader.read();
            if (this.finished) return;
            if (done) {
                this.report(NetworkCloseReason.ClosedByPeer, STREAM_ENDED);
                return;
            }
            if (value !== undefined) for (const frame of this.frames.push(value)) this.receive(frame);
        }
    }

    private receive(frame: Uint8Array): void {
        if (this.finished) return;
        if (this.memberUrl !== undefined) {
            this.handlers.received(frame);
            return;
        }
        this.memberUrl = withQueryParameter(this.url, STREAMED_MEMBER_QUERY_PARAMETER, new TextDecoder().decode(frame));
        this.handlers.opened();
    }

    private post(message: Uint8Array): void {
        const url = this.memberUrl;
        if (url === undefined) return;
        this.sending = this.sending.then(async () => {
            if (this.abort.signal.aborted) return;
            const response = await this.fetch(url, {method: POST_METHOD, body: message, headers: BINARY_HEADERS});
            await response.text();
            if (response.ok) return;
            this.report(response.status === HTTP_PAYLOAD_TOO_LARGE ? NetworkCloseReason.MessageTooLarge : NetworkCloseReason.TransportError, `${this.url}: HTTP ${response.status}`);
        }).catch(error => this.report(NetworkCloseReason.TransportError, `${STREAM_BROKE}: ${errorText(error)}`));
    }

    private report(reason: NetworkCloseReason, detail: string): void {
        if (this.finished) return;
        this.finished = true;
        this.abort.abort();
        this.handlers.closed(reason, detail);
    }
}

export class StreamedSessionTransport implements NetworkClientTransport {
    public constructor(private readonly fetch: SessionFetch) {
    }

    public connect(url: string, handlers: NetworkTransportHandlers): NetworkTransportConnection {
        return new StreamedSessionConnection(this.fetch, url, handlers);
    }
}

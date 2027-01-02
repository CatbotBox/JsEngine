import type {NetworkClientTransport, NetworkTransportConnection, NetworkTransportHandlers} from "../../src/engine/network";
import {MS_PER_SECOND} from "../../src/engine/math";
import type {LineSpeed} from "./loadScenario";

const FRAME_OVERHEAD_BYTES = 60;

export class SlowLine implements NetworkClientTransport {
    private _freeAtMs = 0;

    public constructor(private readonly _transport: NetworkClientTransport, private readonly _line: LineSpeed) {
    }

    public connect(url: string, handlers: NetworkTransportHandlers): NetworkTransportConnection {
        const {bytesPerSecond, oneWayMs} = this._line, connection = this._transport.connect(url, {
            opened: () => handlers.opened(),
            closed: (reason, detail) => handlers.closed(reason, detail),
            received: message => {
                const nowMs = performance.now();
                this._freeAtMs = Math.max(nowMs, this._freeAtMs) + (message.length + FRAME_OVERHEAD_BYTES) / bytesPerSecond * MS_PER_SECOND;
                setTimeout(() => handlers.received(message), this._freeAtMs + oneWayMs - nowMs);
            },
        });
        return {
            send: message => {
                const copy = message.slice();
                setTimeout(() => connection.send(copy), oneWayMs);
            },
            close: () => connection.close(),
        };
    }
}

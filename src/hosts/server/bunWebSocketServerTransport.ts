import type {NetworkListener, NetworkServerTransport, NetworkTransportAcceptor} from "../../engine/network";
import {optionalFeature} from "../../engine/platform";
import {BunWebSocketUpgrades} from "./bunWebSocketUpgrades";
import type {BunUpgradingServer} from "./bunWebSocketUpgrades";
import {listenFailure} from "./webSocketServerLimits";
import type {WebSocketServerLimits} from "./webSocketServerLimits";

export interface BunWebSocketServerTransportOptions extends WebSocketServerLimits {
    readonly hostname?: string;
}

interface BunServer extends BunUpgradingServer {
    readonly port: number | undefined;
    stop(closeActiveConnections?: boolean): unknown;
}

const LET_CLOSING_CONNECTIONS_FINISH = false;

function servedOrPortInUse(port: number, serve: () => BunServer | undefined): BunServer {
    let server: BunServer | undefined;
    try {
        server = serve();
    } catch (error) {
        throw listenFailure(port, error);
    }
    if (server === undefined) throw new Error(`serving WebSocket connections on port ${port} needs the bun runtime`);
    return server;
}

export class BunWebSocketServerTransport implements NetworkServerTransport {
    public constructor(private readonly options: BunWebSocketServerTransportOptions = {}) {
    }

    public listen(port: number, accept: NetworkTransportAcceptor): NetworkListener {
        const upgrades = new BunWebSocketUpgrades(this.options);
        const server = servedOrPortInUse(port, () => optionalFeature("bun", (): BunServer => Bun.serve({
            port,
            hostname: this.options.hostname,
            fetch: (request: Request, upgrading: BunUpgradingServer) => upgrades.accept(request, upgrading, accept),
            websocket: upgrades.handlers,
        })));
        const boundPort = server.port;
        if (boundPort === undefined) throw new Error(`Bun.serve did not report the port it listens on (asked for ${port})`);
        return {
            port: boundPort,
            close: () => {
                upgrades.close();
                void server.stop(LET_CLOSING_CONNECTIONS_FINISH);
            },
        };
    }
}

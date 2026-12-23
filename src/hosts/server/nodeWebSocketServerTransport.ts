import {createServer} from "http";
import type {IncomingMessage, Server} from "http";
import type {AddressInfo} from "net";
import type {Duplex} from "stream";
import type {NetworkListener, NetworkServerTransport, NetworkTransportAcceptor} from "../../engine/network";
import {NodeWebSocketUpgrades, refuseWebSocketUpgrade} from "./nodeWebSocketUpgrades";
import type {NodeWebSocketLimits} from "./nodeWebSocketUpgrades";
import {listenFailure, UPGRADE_REQUIRED_BODY, UPGRADE_REQUIRED_STATUS} from "./webSocketServerLimits";

export interface NodeWebSocketServerTransportOptions extends NodeWebSocketLimits {
    readonly hostname?: string;
}

const NOT_LISTENING_BODY = "nothing listens for WebSocket connections here yet";
const HTTP_SERVICE_UNAVAILABLE = 503;

function boundServer(port: number, hostname: string | undefined): Promise<Server> {
    const server = createServer((_, response) => response.writeHead(UPGRADE_REQUIRED_STATUS).end(UPGRADE_REQUIRED_BODY));
    return new Promise((resolve, reject) => {
        const failed = (error: unknown): void => reject(listenFailure(port, error));
        server.once("error", failed);
        server.listen({port, host: hostname}, () => {
            server.off("error", failed);
            resolve(server);
        });
    });
}

export class NodeWebSocketServerTransport implements NetworkServerTransport {
    private readonly upgrades: NodeWebSocketUpgrades;
    private readonly boundPort: number;
    private accept: NetworkTransportAcceptor | undefined;

    private constructor(private readonly server: Server, private readonly requestedPort: number, limits: NodeWebSocketLimits) {
        this.upgrades = new NodeWebSocketUpgrades(limits);
        this.boundPort = (server.address() as AddressInfo).port;
        server.on("upgrade", (request: IncomingMessage, socket: Duplex, head: Uint8Array) => {
            if (this.accept === undefined) void refuseWebSocketUpgrade(socket, new Response(NOT_LISTENING_BODY, {status: HTTP_SERVICE_UNAVAILABLE}));
            else this.upgrades.accept(request, socket, head, this.accept);
        });
    }

    public static async bind(port: number, options: NodeWebSocketServerTransportOptions = {}): Promise<NodeWebSocketServerTransport> {
        return new NodeWebSocketServerTransport(await boundServer(port, options.hostname), port, options);
    }

    public listen(port: number, accept: NetworkTransportAcceptor): NetworkListener {
        if (port !== this.requestedPort && port !== this.boundPort) throw new Error(`this transport is bound to port ${this.boundPort} and cannot listen on port ${port}`);
        if (this.accept !== undefined) throw new Error(`port ${this.boundPort} already has a listener`);
        this.accept = accept;
        return {port: this.boundPort, close: () => this.close()};
    }

    public close(): void {
        this.upgrades.close();
        this.server.close();
        this.server.closeAllConnections();
    }
}

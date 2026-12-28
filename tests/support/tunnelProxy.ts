import {createServer, request as requestFrom} from "http";
import type {IncomingHttpHeaders, IncomingMessage, OutgoingHttpHeaders, Server, ServerResponse} from "http";
import {connect} from "net";
import type {AddressInfo, Socket} from "net";
import type {Duplex} from "stream";

const LOOPBACK = "127.0.0.1";
const ANY_FREE_PORT = 0;
const FORWARDED_FOR_HEADER = "x-forwarded-for";
const ENTRY_SEPARATOR = ", ";
const HTTP_BAD_GATEWAY = 502;
const HTTP_LINE_END = "\r\n";
const HOP_HEADERS: readonly string[] = ["connection", "keep-alive", "transfer-encoding"];

export type ClientAddressOf = (request: IncomingMessage) => string | undefined;

export interface TunnelProxyOptions {
    readonly targetPort: number;
    readonly publicHost: string;
    readonly forwardedAddressOf: ClientAddressOf;
}

export interface TunnelProxy {
    readonly port: number;
    close(): Promise<void>;
}

export function forwardsNoAddress(): undefined {
    return undefined;
}

function withoutHopHeaders(headers: IncomingHttpHeaders): OutgoingHttpHeaders {
    return Object.fromEntries(Object.entries(headers).filter(([name]) => !HOP_HEADERS.includes(name)));
}

function publicHeaders(request: IncomingMessage, {publicHost, forwardedAddressOf}: TunnelProxyOptions): OutgoingHttpHeaders {
    const address = forwardedAddressOf(request), written = request.headers[FORWARDED_FOR_HEADER];
    const forwarded = address === undefined ? {} : {[FORWARDED_FOR_HEADER]: [written, address].flat().filter(entry => entry !== undefined).join(ENTRY_SEPARATOR)};
    return {...request.headers, ...forwarded, host: publicHost};
}

function forwardRequest(request: IncomingMessage, response: ServerResponse, options: TunnelProxyOptions): void {
    const headers = {...publicHeaders(request, options)};
    for (const name of HOP_HEADERS) delete headers[name];
    const forwarded = requestFrom({host: LOOPBACK, port: options.targetPort, method: request.method, path: request.url, headers}, answer => {
        response.writeHead(answer.statusCode ?? HTTP_BAD_GATEWAY, withoutHopHeaders(answer.headers));
        answer.pipe(response);
    });
    forwarded.on("error", () => {
        if (!response.headersSent) response.writeHead(HTTP_BAD_GATEWAY);
        response.end();
    });
    response.on("close", () => forwarded.destroy());
    request.pipe(forwarded);
}

function upgradeText(request: IncomingMessage, options: TunnelProxyOptions): string {
    const headers = Object.entries(publicHeaders(request, options)).flatMap(([name, value]) => [value ?? []].flat().map(text => `${name}: ${text}`));
    return [`${request.method} ${request.url} HTTP/1.1`, ...headers].join(HTTP_LINE_END) + HTTP_LINE_END + HTTP_LINE_END;
}

function forwardUpgrade(request: IncomingMessage, client: Duplex, firstBytes: Uint8Array, options: TunnelProxyOptions): Socket {
    const target = connect(options.targetPort, LOOPBACK, () => {
        target.write(upgradeText(request, options));
        if (firstBytes.length > 0) target.write(firstBytes);
        target.pipe(client);
        client.pipe(target);
    });
    for (const [from, to] of [[target, client], [client, target]]) for (const ending of ["error", "close"]) from.on(ending, () => to.destroy());
    return target;
}

function listening(server: Server): Promise<number> {
    return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(ANY_FREE_PORT, LOOPBACK, () => resolve((server.address() as AddressInfo).port));
    });
}

export async function startTunnelProxy(options: TunnelProxyOptions): Promise<TunnelProxy> {
    const upgraded = new Set<Socket>(), server = createServer((request, response) => forwardRequest(request, response, options));
    server.on("upgrade", (request: IncomingMessage, client: Duplex, firstBytes: Uint8Array) => {
        const target = forwardUpgrade(request, client, firstBytes, options);
        upgraded.add(target);
        target.on("close", () => upgraded.delete(target));
    });
    return {
        port: await listening(server),
        close: () => new Promise(resolve => {
            for (const target of upgraded) target.destroy();
            server.close(() => resolve());
            server.closeAllConnections();
        }),
    };
}

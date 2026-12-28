import type {HostedGameServerReport} from "./hostedGameServerMessages";

export interface HostedGameServerParent {
    report(report: HostedGameServerReport): void;
    onRequest(listener: (request: unknown) => void): void;
}

export interface WindowParentPort {
    postMessage(message: HostedGameServerReport): void;
    on(event: "message", listener: (event: {readonly data: unknown}) => void): void;
}

export interface StartedProcess {
    readonly parentPort?: WindowParentPort;
    send?(message: HostedGameServerReport): unknown;
    on(event: "message", listener: (message: unknown) => void): unknown;
    on(event: "disconnect", listener: () => void): unknown;
    exit(code: number): void;
}

export const NO_PARENT_FAILURE = "a hosted game server is started by the window or the site of its game, which tells it where to listen";

const PARENT_GONE_EXIT_CODE = 0;

function windowParent(port: WindowParentPort): HostedGameServerParent {
    return {
        report: report => port.postMessage(report),
        onRequest: listener => port.on("message", ({data}) => listener(data)),
    };
}

function processParent(started: StartedProcess, send: (report: HostedGameServerReport) => unknown): HostedGameServerParent {
    started.on("disconnect", () => started.exit(PARENT_GONE_EXIT_CODE));
    return {
        report: report => void send(report),
        onRequest: listener => void started.on("message", listener),
    };
}

export function hostedGameServerParentOf(started: StartedProcess): HostedGameServerParent {
    if (started.parentPort !== undefined) return windowParent(started.parentPort);
    const send = started.send?.bind(started);
    if (send === undefined) throw new Error(NO_PARENT_FAILURE);
    return processParent(started, send);
}

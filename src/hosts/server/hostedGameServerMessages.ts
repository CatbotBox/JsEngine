import {isGameServerAddress, isHostedPort} from "../../engine/network/gameServerRoutes";
import type {GameServerAddress, GameServerStartRequest} from "../../engine/network/gameServerRoutes";

export interface HostedGameServerStartRequest extends GameServerStartRequest {
    readonly kind: "start";
    readonly directory: string;
}

export interface HostedGameServerStopRequest {
    readonly kind: "stop";
}

export type HostedGameServerRequest = HostedGameServerStartRequest | HostedGameServerStopRequest;

export interface HostedGameServerListening extends GameServerAddress {
    readonly kind: "listening";
}

export interface HostedGameServerFailed {
    readonly kind: "failed";
    readonly reason: string;
}

export type HostedGameServerReport = HostedGameServerListening | HostedGameServerFailed;

type Fields = {readonly [key: string]: unknown};

function isObject(value: unknown): value is Fields {
    return typeof value === "object" && value !== null;
}

export function isHostedGameServerRequest(value: unknown): value is HostedGameServerRequest {
    if (!isObject(value)) return false;
    return value.kind === "stop" || (value.kind === "start" && isHostedPort(value.port) && typeof value.directory === "string");
}

export function isHostedGameServerReport(value: unknown): value is HostedGameServerReport {
    if (!isObject(value)) return false;
    return value.kind === "failed" ? typeof value.reason === "string" : value.kind === "listening" && isGameServerAddress(value);
}

import {isGameServerAddress, isHostedPort} from "../../engine/network/gameServerRoutes";
import type {GameServerAddress, GameServerStartRequest} from "../../engine/network/gameServerRoutes";

export const HostedServerReach = {
    LocalNetwork: "localNetwork",
    ThisComputer: "thisComputer",
} as const;

export type HostedServerReach = typeof HostedServerReach[keyof typeof HostedServerReach];

export interface HostedGameServerStartRequest extends GameServerStartRequest {
    readonly kind: "start";
    readonly directory: string;
    readonly reach: HostedServerReach;
}

export interface HostedGameServerStopRequest {
    readonly kind: "stop";
}

export interface HostedGameServerSignOfLifeRequest {
    readonly kind: "signOfLife";
}

export type HostedGameServerRequest = HostedGameServerStartRequest | HostedGameServerStopRequest | HostedGameServerSignOfLifeRequest;

export interface HostedGameServerListening extends GameServerAddress {
    readonly kind: "listening";
}

export interface HostedGameServerFailed {
    readonly kind: "failed";
    readonly reason: string;
}

export type HostedGameServerReport = HostedGameServerListening | HostedGameServerFailed;

export interface HostedGameServerSignOfLife {
    readonly kind: "alive";
    readonly residentBytes: number;
}

type Fields = {readonly [key: string]: unknown};

function isObject(value: unknown): value is Fields {
    return typeof value === "object" && value !== null;
}

function isHostedServerReach(value: unknown): value is HostedServerReach {
    return value === HostedServerReach.LocalNetwork || value === HostedServerReach.ThisComputer;
}

export function isHostedGameServerRequest(value: unknown): value is HostedGameServerRequest {
    if (!isObject(value)) return false;
    return value.kind === "stop" || value.kind === "signOfLife" || (value.kind === "start" && isHostedPort(value.port) && typeof value.directory === "string" && isHostedServerReach(value.reach));
}

export function isHostedGameServerReport(value: unknown): value is HostedGameServerReport {
    if (!isObject(value)) return false;
    return value.kind === "failed" ? typeof value.reason === "string" : value.kind === "listening" && isGameServerAddress(value);
}

export function isHostedGameServerSignOfLife(value: unknown): value is HostedGameServerSignOfLife {
    return isObject(value) && value.kind === "alive" && Number.isSafeInteger(value.residentBytes);
}

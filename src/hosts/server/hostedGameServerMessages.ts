import {isBoardId} from "../../engine/leaderboards/leaderboardSettings";
import {isGameServerAddress, isHostedPort} from "../../engine/network/gameServerRoutes";
import type {GameServerAddress, GameServerStartRequest} from "../../engine/network/gameServerRoutes";
import {jsonRecordOf} from "../../engine/online/jsonRecord";
import type {TeamScoreReport} from "../../engine/platform/platform";
import type {ServerLoadReport} from "./serverLoad";

export const HostedServerReach = {
    LocalNetwork: "localNetwork",
    ThisComputer: "thisComputer",
} as const;

export type HostedServerReach = typeof HostedServerReach[keyof typeof HostedServerReach];

export interface HostedGameServerStartRequest extends GameServerStartRequest {
    readonly kind: "start";
    readonly directory: string;
    readonly reach: HostedServerReach;
    readonly savedWorldFolderOrNone?: string;
}

export interface HostedGameServerRestartNotice {
    readonly kind: "announceRestart";
    readonly seconds: number;
}

export interface HostedGameServerStopRequest {
    readonly kind: "stop";
}

export interface HostedGameServerSignOfLifeRequest {
    readonly kind: "signOfLife";
}

export type HostedGameServerRequest = HostedGameServerStartRequest | HostedGameServerStopRequest | HostedGameServerSignOfLifeRequest | HostedGameServerRestartNotice;

export interface HostedGameServerListening extends GameServerAddress {
    readonly kind: "listening";
}

export interface HostedGameServerFailed {
    readonly kind: "failed";
    readonly reason: string;
}

export type HostedGameServerReport = HostedGameServerListening | HostedGameServerFailed;

export interface LastingWorldHealth extends ServerLoadReport {
    readonly players: number;
    readonly msSinceSavedOrNull: number | null;
    readonly waitingRecords: number;
    readonly saveFailureOrNull: string | null;
    readonly saveProblemOrNull: string | null;
}

export interface HostedGameServerSignOfLife {
    readonly kind: "alive";
    readonly residentBytes: number;
    readonly worldOrNone?: LastingWorldHealth;
}

export interface HostedGameServerTeamScore extends TeamScoreReport {
    readonly kind: "teamScore";
}

export const MOST_TEAM_SCORE_DETAILS = 8;

type Fields = {readonly [key: string]: unknown};

function isObject(value: unknown): value is Fields {
    return typeof value === "object" && value !== null;
}

function isHostedServerReach(value: unknown): value is HostedServerReach {
    return value === HostedServerReach.LocalNetwork || value === HostedServerReach.ThisComputer;
}

export function isHostedGameServerRequest(value: unknown): value is HostedGameServerRequest {
    if (!isObject(value)) return false;
    switch (value.kind) {
        case "stop":
        case "signOfLife":
            return true;
        case "announceRestart":
            return Number.isSafeInteger(value.seconds);
        case "start":
            return isHostedPort(value.port) && typeof value.directory === "string" && isHostedServerReach(value.reach) && (value.savedWorldFolderOrNone === undefined || typeof value.savedWorldFolderOrNone === "string");
        default:
            return false;
    }
}

export function isHostedGameServerReport(value: unknown): value is HostedGameServerReport {
    if (!isObject(value)) return false;
    return value.kind === "failed" ? typeof value.reason === "string" : value.kind === "listening" && isGameServerAddress(value);
}

function isTextOrNull(value: unknown): boolean {
    return value === null || typeof value === "string";
}

function isLastingWorldHealth(value: unknown): value is LastingWorldHealth {
    if (!isObject(value)) return false;
    const numbers = [value.ticksPerSecond, value.tickMs, value.longestFrameMs, value.busyShare, value.players, value.waitingRecords];
    return numbers.every(Number.isFinite) && typeof value.isOverloaded === "boolean" && (value.msSinceSavedOrNull === null || Number.isFinite(value.msSinceSavedOrNull)) && isTextOrNull(value.saveFailureOrNull) && isTextOrNull(value.saveProblemOrNull);
}

export function isHostedGameServerSignOfLife(value: unknown): value is HostedGameServerSignOfLife {
    return isObject(value) && value.kind === "alive" && Number.isSafeInteger(value.residentBytes) && (value.worldOrNone === undefined || isLastingWorldHealth(value.worldOrNone));
}

function isShortId(value: unknown): value is string {
    return typeof value === "string" && isBoardId(value);
}

function areTeamScoreDetails(value: unknown): boolean {
    const details = jsonRecordOf(value);
    if (details === undefined || Object.keys(details).length > MOST_TEAM_SCORE_DETAILS) return false;
    return Object.entries(details).every(([id, amount]) => isBoardId(id) && Number.isSafeInteger(amount));
}

export function isHostedGameServerTeamScore(value: unknown): value is HostedGameServerTeamScore {
    return isObject(value) && value.kind === "teamScore" && isShortId(value.group) && isShortId(value.board) && Number.isSafeInteger(value.score) && areTeamScoreDetails(value.details);
}

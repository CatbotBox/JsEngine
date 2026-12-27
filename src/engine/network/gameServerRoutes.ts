export const GAME_SERVER_PATH = "/__game-server";
export const GAME_SERVER_START_PATH = `${GAME_SERVER_PATH}/start`;
export const GAME_SERVER_STOP_PATH = `${GAME_SERVER_PATH}/stop`;

export const GAME_SERVER_REQUEST_TYPE = "application/json";

export interface GameServerStartRequest {
    readonly port: number;
}

export interface GameServerStopRequest {
    readonly id: number;
}

export interface GameServerAddress {
    readonly port: number;
    readonly lanAddresses: readonly string[];
}

export interface StartedGameServer extends GameServerAddress {
    readonly id: number;
}

type Fields = {readonly [key: string]: unknown};

const ANY_FREE_PORT = 0;
const FIRST_UNRESERVED_PORT = 1024;
const LAST_PORT = 65535;

export const HOSTED_PORTS_TEXT = `${ANY_FREE_PORT} (any free port) or ${FIRST_UNRESERVED_PORT} to ${LAST_PORT}`;

function isObject(value: unknown): value is Fields {
    return typeof value === "object" && value !== null;
}

function isTextList(value: unknown): value is readonly string[] {
    return Array.isArray(value) && value.every(each => typeof each === "string");
}

export function isHostedPort(value: unknown): value is number {
    return Number.isInteger(value) && (value === ANY_FREE_PORT || ((value as number) >= FIRST_UNRESERVED_PORT && (value as number) <= LAST_PORT));
}

function parsedJsonOrNone(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        return undefined;
    }
}

export function gameServerStartRequestOfText(text: string): GameServerStartRequest | undefined {
    const request = parsedJsonOrNone(text);
    return isObject(request) && isHostedPort(request.port) ? {port: request.port} : undefined;
}

export function gameServerStopRequestOfText(text: string): GameServerStopRequest | undefined {
    const request = parsedJsonOrNone(text);
    return isObject(request) && typeof request.id === "number" ? {id: request.id} : undefined;
}

export function isGameServerAddress(value: unknown): value is GameServerAddress {
    return isObject(value) && isHostedPort(value.port) && value.port !== ANY_FREE_PORT && isTextList(value.lanAddresses);
}

export function startedGameServerOfText(text: string): StartedGameServer | undefined {
    const started = parsedJsonOrNone(text);
    return isGameServerAddress(started) && typeof (started as Partial<StartedGameServer>).id === "number" ? started as StartedGameServer : undefined;
}

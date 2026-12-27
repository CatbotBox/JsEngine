import {gameServerStartRequestOfText, isGameServerAddress} from "../../engine/network/gameServerRoutes";
import type {GameServerAddress, GameServerStartRequest} from "../../engine/network/gameServerRoutes";
import {PLAYER_FRAME_HEAD_BYTES} from "./playerFrames";

export const HOSTED_GAME_ROUTE = "hosted-game";
export const HOSTED_GAME_QUERY_PARAMETER = "game";
export const FRAMES_BATCH_QUERY_PARAMETER = "batch";
export const MAX_PLAYER_MESSAGE_BYTES = 1024 * 1024;
export const MAX_PLAYER_FRAME_BYTES = PLAYER_FRAME_HEAD_BYTES + MAX_PLAYER_MESSAGE_BYTES;
export const MAX_FRAMES_REQUEST_BYTES = 4 * MAX_PLAYER_MESSAGE_BYTES;

export interface HostedGameRequest extends GameServerStartRequest {
    readonly maxMessageBytes: number;
}

export interface OpenedHostedGame extends GameServerAddress {
    readonly id: string;
}

const BATCH_TEXT = /^[1-9]\d{0,14}$/;

export function framesBatchOf(textOrNull: string | null): number | undefined {
    return textOrNull !== null && BATCH_TEXT.test(textOrNull) ? Number(textOrNull) : undefined;
}

function isMessageBytes(value: unknown): value is number {
    return Number.isInteger(value) && (value as number) > 0 && (value as number) <= MAX_PLAYER_MESSAGE_BYTES;
}

export function hostedGameRequestOf(text: string): HostedGameRequest | undefined {
    const start = gameServerStartRequestOfText(text);
    if (start === undefined) return undefined;
    const {maxMessageBytes} = JSON.parse(text) as Partial<HostedGameRequest>;
    return isMessageBytes(maxMessageBytes) ? {...start, maxMessageBytes} : undefined;
}

export function openedHostedGameOf(text: string): OpenedHostedGame | undefined {
    const opened: unknown = JSON.parse(text);
    return isGameServerAddress(opened) && typeof (opened as Partial<OpenedHostedGame>).id === "string" ? opened as OpenedHostedGame : undefined;
}

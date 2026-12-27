import {isHostedPort} from "../../engine/network/gameServerRoutes";
import type {GameServerAddress} from "../../engine/network/gameServerRoutes";
import {MAX_PLAYER_MESSAGE_BYTES} from "../project/hostedGameApi";

export const HOSTED_GAME_MESSAGE_TYPE = "jsengine-hosted-game";

export type HostingRequest =
    | {readonly kind: "askCanHost"}
    | {readonly kind: "start"; readonly launch: number; readonly port: number}
    | {readonly kind: "stop"; readonly launch: number};

export type HostingAnswer =
    | {readonly kind: "canHost"}
    | {readonly kind: "started"; readonly launch: number; readonly address: GameServerAddress}
    | {readonly kind: "failed"; readonly launch: number; readonly reason: string};

export type ServedWorldRequest =
    | {readonly kind: "openPort"; readonly maxMessageBytes: number}
    | {readonly kind: "toPlayers"; readonly frames: Uint8Array[]};

export type ServedWorldMessage =
    | {readonly kind: "serve"; readonly port: number}
    | {readonly kind: "portOpened"; readonly port: number}
    | {readonly kind: "portRefused"; readonly reason: string}
    | {readonly kind: "fromPlayers"; readonly frames: Uint8Array[]};

type HostedGameFields = HostingRequest | HostingAnswer | ServedWorldRequest | ServedWorldMessage;

export type HostedGameMessage = HostedGameFields & {readonly type: typeof HOSTED_GAME_MESSAGE_TYPE};

export function hostedGameMessage(fields: HostedGameFields): HostedGameMessage {
    return {type: HOSTED_GAME_MESSAGE_TYPE, ...fields};
}

export function hostedGameMessageOf(data: unknown): HostedGameMessage | undefined {
    return typeof data === "object" && data !== null && (data as {readonly type?: unknown}).type === HOSTED_GAME_MESSAGE_TYPE ? data as HostedGameMessage : undefined;
}

export function hostingRequestOf(data: unknown): HostingRequest | undefined {
    const message = hostedGameMessageOf(data);
    switch (message?.kind) {
        case "askCanHost":
            return message;
        case "start":
            return Number.isInteger(message.launch) && isHostedPort(message.port) ? message : undefined;
        case "stop":
            return Number.isInteger(message.launch) ? message : undefined;
        default:
            return undefined;
    }
}

export function askedMessageBytesOf(data: unknown): number | undefined {
    const message = hostedGameMessageOf(data);
    if (message?.kind !== "openPort" || !Number.isInteger(message.maxMessageBytes) || message.maxMessageBytes <= 0) return undefined;
    return Math.min(message.maxMessageBytes, MAX_PLAYER_MESSAGE_BYTES);
}

export function framesToPlayersOf(data: unknown): Uint8Array[] | undefined {
    const message = hostedGameMessageOf(data);
    return message?.kind === "toPlayers" && Array.isArray(message.frames) && message.frames.every(frame => frame instanceof Uint8Array) ? message.frames : undefined;
}

import {NetworkCloseReason} from "./networkCloseReason";
import type {NetworkLink} from "./networkLink";
import type {NetworkMessageCodec} from "./networkMessageCodec";
import {MalformedNetworkMessageError, NetworkMessageKind} from "./networkMessages";
import type {NetworkMessage} from "./networkMessages";

export const UNEXPECTED_GAME_MESSAGE = "received an unexpected GameMessage";

export function decodedOrClosed(codec: NetworkMessageCodec, link: NetworkLink, payload: Uint8Array, gameMessagesOrNone?: object): NetworkMessage | undefined {
    try {
        const message = codec.decode(payload);
        if (message.kind === NetworkMessageKind.GameMessage && gameMessagesOrNone === undefined) throw new MalformedNetworkMessageError(UNEXPECTED_GAME_MESSAGE);
        return message;
    } catch (error) {
        if (!(error instanceof MalformedNetworkMessageError)) throw error;
        link.closeWith(NetworkCloseReason.MalformedMessage, error.message);
        return undefined;
    }
}

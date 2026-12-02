import {NetworkCloseReason} from "./networkCloseReason";
import type {NetworkLink} from "./networkLink";
import type {NetworkMessageCodec} from "./networkMessageCodec";
import {MalformedNetworkMessageError} from "./networkMessages";
import type {NetworkMessage} from "./networkMessages";

export function decodedOrClosed(codec: NetworkMessageCodec, link: NetworkLink, payload: Uint8Array): NetworkMessage | undefined {
    try {
        return codec.decode(payload);
    } catch (error) {
        if (!(error instanceof MalformedNetworkMessageError)) throw error;
        link.closeWith(NetworkCloseReason.MalformedMessage, error.message);
        return undefined;
    }
}

import type {PlayerProof} from "./clientIdentity";
import type {NetworkRejectReason} from "./networkMessages";

export interface PlayerChallenge {
    readonly nonce: Uint8Array;
    readonly isKnown: boolean;
}

export interface AdmittedPlayer {
    readonly playerId: string;
    readonly tag: Uint8Array;
}

export interface MoveCode {
    readonly code: string;
    readonly validMs: number;
}

export interface ServerIdentity {
    readonly rejoinMs: number;
    challengeFor(tag: Uint8Array): PlayerChallenge;
    admit(tag: Uint8Array, challenge: PlayerChallenge, proof: PlayerProof, addressOrNone: string | undefined): AdmittedPlayer | NetworkRejectReason;
    newMoveCodeFor(tag: Uint8Array): MoveCode | undefined;
}

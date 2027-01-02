import type {NetworkRejectReason} from "./networkMessages";

export interface PlayerProof {
    readonly proof: Uint8Array;
    readonly verifierOrNone: Uint8Array | undefined;
    readonly moveCode: string;
}

export interface ClientCredential {
    readonly tag: Uint8Array;
    proofFor(nonce: Uint8Array, isKnown: boolean): PlayerProof;
}

export interface ClientIdentity {
    readonly mostRejoinTries: number;
    credentialFor(serverUrl: string): ClientCredential | undefined;
    joined(): void;
    refused(reason: NetworkRejectReason): void;
    moveCodeReceived(code: string, validMs: number): void;
}

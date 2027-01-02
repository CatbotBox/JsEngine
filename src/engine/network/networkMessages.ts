export {MalformedNetworkMessageError} from "./malformedNetworkMessageError";

export const NETWORK_PROTOCOL_VERSION = 12;
export const UNKNOWN_REPLICATION_HASH = 0;
export const UNKNOWN_INPUT_COMMAND_HASH = 0;
export const NO_REPORTED_INPUT_TICK = 0;
export const NO_REPORTED_INPUT_MARGIN_TICKS = 0;

export const NetworkMessageKind = {
    Hello: 1,
    Welcome: 2,
    Reject: 3,
    LoadScene: 4,
    Snapshot: 5,
    InputCommands: 6,
    GameMessage: 7,
    PlayerChallenge: 8,
    PlayerProof: 9,
    Leave: 10,
    MoveCodeRequest: 11,
    MoveCode: 12,
    KindMessage: 13,
    RestartNotice: 14,
    PrivateState: 15,
    TilePieces: 20,
} as const;

export type NetworkMessageKind = typeof NetworkMessageKind[keyof typeof NetworkMessageKind];

export const NetworkRejectReason = {
    ProtocolMismatch: 1,
    ReplicationMismatch: 2,
    InputCommandMismatch: 3,
    ServerFull: 4,
    TooManyFromHere: 5,
    PlayingElsewhere: 6,
    PlayerMoved: 7,
    MoveCodeWrong: 8,
    TooManyMoveTries: 9,
    TooManyNewPlayers: 10,
    PlayerNotProven: 11,
    PlayerNeeded: 12,
    Dismissed: 13,
} as const;

export type NetworkRejectReason = typeof NetworkRejectReason[keyof typeof NetworkRejectReason];

export interface HelloMessage {
    readonly kind: typeof NetworkMessageKind.Hello;
    readonly protocolVersion: number;
    readonly replicationHash: number;
    readonly inputCommandHash: number;
    readonly playerTagOrNone?: Uint8Array;
}

export interface WelcomeMessage {
    readonly kind: typeof NetworkMessageKind.Welcome;
    readonly connectionId: number;
    readonly scenePath: string;
}

export interface RejectMessage {
    readonly kind: typeof NetworkMessageKind.Reject;
    readonly reason: NetworkRejectReason;
    readonly detail: string;
}

export interface LoadSceneMessage {
    readonly kind: typeof NetworkMessageKind.LoadScene;
    readonly scenePath: string;
}

export interface SnapshotMessage {
    readonly kind: typeof NetworkMessageKind.Snapshot;
    readonly reportedInputTick: number;
    readonly inputMarginTicks: number;
    readonly lateInputCount: number;
    readonly payload: Uint8Array;
}

export interface InputCommandsMessage {
    readonly kind: typeof NetworkMessageKind.InputCommands;
    readonly payload: Uint8Array;
}

export interface GameMessage {
    readonly kind: typeof NetworkMessageKind.GameMessage;
    readonly payload: Uint8Array;
}

export interface RestartNoticeMessage {
    readonly kind: typeof NetworkMessageKind.RestartNotice;
    readonly seconds: number;
}

export interface TilePiecesMessage {
    readonly kind: typeof NetworkMessageKind.TilePieces;
    readonly payload: Uint8Array;
}

export interface PlayerChallengeMessage {
    readonly kind: typeof NetworkMessageKind.PlayerChallenge;
    readonly nonce: Uint8Array;
    readonly isKnown: boolean;
}

export interface PlayerProofMessage {
    readonly kind: typeof NetworkMessageKind.PlayerProof;
    readonly proof: Uint8Array;
    readonly verifierOrNone: Uint8Array | undefined;
    readonly moveCode: string;
}

export interface LeaveMessage {
    readonly kind: typeof NetworkMessageKind.Leave;
}

export interface MoveCodeRequestMessage {
    readonly kind: typeof NetworkMessageKind.MoveCodeRequest;
}

export interface MoveCodeMessage {
    readonly kind: typeof NetworkMessageKind.MoveCode;
    readonly code: string;
    readonly validMs: number;
}

export interface KindMessage {
    readonly kind: typeof NetworkMessageKind.KindMessage;
    readonly number: number;
    readonly payload: Uint8Array;
}

export interface PrivateStateMessage {
    readonly kind: typeof NetworkMessageKind.PrivateState;
    readonly payload: Uint8Array;
}

export type PlayerMessage = PlayerChallengeMessage | PlayerProofMessage | LeaveMessage | MoveCodeRequestMessage | MoveCodeMessage;

export type NetworkMessage = RestartNoticeMessage | HelloMessage | WelcomeMessage | RejectMessage | LoadSceneMessage | SnapshotMessage | InputCommandsMessage | GameMessage | PlayerMessage | KindMessage | PrivateStateMessage | TilePiecesMessage;

export {MalformedNetworkMessageError} from "./malformedNetworkMessageError";

export const NETWORK_PROTOCOL_VERSION = 9;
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
    RestartNotice: 14,
} as const;

export type NetworkMessageKind = typeof NetworkMessageKind[keyof typeof NetworkMessageKind];

export const NetworkRejectReason = {
    ProtocolMismatch: 1,
    ReplicationMismatch: 2,
    InputCommandMismatch: 3,
} as const;

export type NetworkRejectReason = typeof NetworkRejectReason[keyof typeof NetworkRejectReason];

export interface HelloMessage {
    readonly kind: typeof NetworkMessageKind.Hello;
    readonly protocolVersion: number;
    readonly replicationHash: number;
    readonly inputCommandHash: number;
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

export type NetworkMessage = RestartNoticeMessage | HelloMessage | WelcomeMessage | RejectMessage | LoadSceneMessage | SnapshotMessage | InputCommandsMessage | GameMessage;

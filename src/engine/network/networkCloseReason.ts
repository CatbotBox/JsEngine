export const NetworkCloseReason = {
    ClosedLocally: "closedLocally",
    ClosedByPeer: "closedByPeer",
    Refused: "refused",
    TimedOut: "timedOut",
    MessageTooLarge: "messageTooLarge",
    MalformedMessage: "malformedMessage",
    TransportError: "transportError",
} as const;

export type NetworkCloseReason = typeof NetworkCloseReason[keyof typeof NetworkCloseReason];

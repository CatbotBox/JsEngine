export interface HostCommandReply {
    readonly channel: string;
    readonly opcode: number;
    readonly fields: readonly number[];
    readonly textOrNone?: string;
    readonly bytesOrNone?: ArrayBuffer;
}

export type HostCommandReplyListener = (reply: HostCommandReply) => void;

export function isHostCommandReply(value: unknown): value is HostCommandReply {
    if (typeof value !== "object" || value === null) return false;
    const reply = value as {channel?: unknown, opcode?: unknown, fields?: unknown, textOrNone?: unknown};
    return typeof reply.channel === "string" && typeof reply.opcode === "number" && Array.isArray(reply.fields) && reply.fields.every(field => typeof field === "number")
        && (reply.textOrNone === undefined || typeof reply.textOrNone === "string");
}

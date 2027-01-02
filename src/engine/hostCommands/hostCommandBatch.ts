export interface HostCommandBatch {
    readonly channels: readonly string[];
    readonly records: Float64Array;
    readonly payloads: readonly ArrayBuffer[];
}

export interface HostCommandPlayer {
    play(batch: HostCommandBatch): void;
}

export const HOST_COMMAND_HEADER_LENGTH = 3;
export const HOST_COMMAND_CHANNEL_OFFSET = 0;
export const HOST_COMMAND_OPCODE_OFFSET = 1;
export const HOST_COMMAND_FIELD_COUNT_OFFSET = 2;

export const MAX_HOST_COMMAND_CHANNELS = 1024;

const FIRST = 0;

function isWholeNumberBelow(value: number, end: number): boolean {
    return Number.isInteger(value) && value >= FIRST && value < end;
}

function recordsFit(records: Float64Array, channelCount: number): boolean {
    const end = records.length;
    let start = FIRST;
    while (start < end) {
        const fields = start + HOST_COMMAND_HEADER_LENGTH;
        if (fields > end || !isWholeNumberBelow(records[start + HOST_COMMAND_CHANNEL_OFFSET], channelCount)) return false;
        if (!isWholeNumberBelow(records[start + HOST_COMMAND_FIELD_COUNT_OFFSET], end - fields + 1)) return false;
        start = fields + records[start + HOST_COMMAND_FIELD_COUNT_OFFSET];
    }
    return true;
}

export function hostCommandBatchProblem({channels, records, payloads}: HostCommandBatch): string | undefined {
    if (channels.length > MAX_HOST_COMMAND_CHANNELS) return `it names ${channels.length} channels, more than ${MAX_HOST_COMMAND_CHANNELS}`;
    if (payloads.length > records.length) return `it carries ${payloads.length} payloads, more than its records can name`;
    for (let index = FIRST; index < channels.length; index++) if (typeof channels[index] !== "string") return "it names a channel that is not a string";
    for (let index = FIRST; index < payloads.length; index++) if (!(payloads[index] instanceof ArrayBuffer)) return "it carries a payload that is not an ArrayBuffer";
    return recordsFit(records, channels.length) ? undefined : "a record names no channel of it, or has a field count that is not a whole number that fits it";
}

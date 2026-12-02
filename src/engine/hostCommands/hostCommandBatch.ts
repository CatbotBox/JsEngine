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

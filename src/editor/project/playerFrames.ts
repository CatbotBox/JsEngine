import {streamedFrame} from "./streamedFrames";

export const PlayerFrameKind = {
    Joined: 1,
    Message: 2,
    Left: 3,
    Read: 4,
} as const;

export type PlayerFrameKind = typeof PlayerFrameKind[keyof typeof PlayerFrameKind];

export interface PlayerFrame {
    readonly kind: PlayerFrameKind;
    readonly player: number;
    readonly bytes: Uint8Array;
}

export interface ReadAmount {
    readonly messages: number;
    readonly bytes: number;
}

const KIND_OFFSET = 0;
const PLAYER_OFFSET = 1;
const LITTLE_ENDIAN = true;
const UINT32_BYTES = 4;
const READ_MESSAGES_OFFSET = 0;
const READ_BYTES_OFFSET = READ_MESSAGES_OFFSET + UINT32_BYTES;
const READ_AMOUNT_BYTES = READ_BYTES_OFFSET + UINT32_BYTES;
const NO_BYTES = new Uint8Array(0);
const KINDS: ReadonlySet<number> = new Set(Object.values(PlayerFrameKind));

export const PLAYER_FRAME_HEAD_BYTES = PLAYER_OFFSET + UINT32_BYTES;

function viewOf(bytes: Uint8Array): DataView {
    return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

export function playerFrame(kind: PlayerFrameKind, player: number, bytes: Uint8Array = NO_BYTES): Uint8Array {
    const payload = new Uint8Array(PLAYER_FRAME_HEAD_BYTES + bytes.length);
    payload[KIND_OFFSET] = kind;
    viewOf(payload).setUint32(PLAYER_OFFSET, player, LITTLE_ENDIAN);
    payload.set(bytes, PLAYER_FRAME_HEAD_BYTES);
    return streamedFrame(payload);
}

export function playerFrameOf(payload: Uint8Array): PlayerFrame | undefined {
    const kind = payload[KIND_OFFSET], leastBytes = PLAYER_FRAME_HEAD_BYTES + (kind === PlayerFrameKind.Read ? READ_AMOUNT_BYTES : 0);
    if (payload.length < leastBytes || !KINDS.has(kind)) return undefined;
    return {kind: kind as PlayerFrameKind, player: viewOf(payload).getUint32(PLAYER_OFFSET, LITTLE_ENDIAN), bytes: payload.subarray(PLAYER_FRAME_HEAD_BYTES)};
}

export function readFrame(player: number, {messages, bytes}: ReadAmount): Uint8Array {
    const amount = new Uint8Array(READ_AMOUNT_BYTES), view = viewOf(amount);
    view.setUint32(READ_MESSAGES_OFFSET, messages, LITTLE_ENDIAN);
    view.setUint32(READ_BYTES_OFFSET, bytes, LITTLE_ENDIAN);
    return playerFrame(PlayerFrameKind.Read, player, amount);
}

export function readAmountOf({bytes}: PlayerFrame): ReadAmount {
    const view = viewOf(bytes);
    return {messages: view.getUint32(READ_MESSAGES_OFFSET, LITTLE_ENDIAN), bytes: view.getUint32(READ_BYTES_OFFSET, LITTLE_ENDIAN)};
}

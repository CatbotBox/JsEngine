export const GAME_VIEW_MESSAGE_TYPE = "jsengine-game-view";

type GameViewType = typeof GAME_VIEW_MESSAGE_TYPE;

export interface GameViewSendBitmapsMessage {
    readonly type: GameViewType;
    readonly kind: "sendBitmaps";
}

export interface GameViewPresentedMessage {
    readonly type: GameViewType;
    readonly kind: "presented";
}

export type GameViewPageMessage = GameViewSendBitmapsMessage | GameViewPresentedMessage;

export interface GameViewBitmapFrame {
    readonly bitmap: ImageBitmap;
    readonly widthPx: number;
    readonly heightPx: number;
}

export interface GameViewBitmapFrameMessage {
    readonly type: GameViewType;
    readonly kind: "bitmapFrame";
    readonly frame: GameViewBitmapFrame;
}

interface GameViewFields {
    readonly type?: unknown;
    readonly kind?: unknown;
    readonly frame?: unknown;
}

interface BitmapFrameFields {
    readonly bitmap?: {readonly close?: unknown};
    readonly widthPx?: unknown;
    readonly heightPx?: unknown;
}

function gameViewFields(value: unknown): GameViewFields | undefined {
    if (typeof value !== "object" || value === null) return undefined;
    const fields = value as GameViewFields;
    return fields.type === GAME_VIEW_MESSAGE_TYPE ? fields : undefined;
}

function isPositiveWholeNumber(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function isGameViewBitmapFrame(value: unknown): value is GameViewBitmapFrame {
    if (typeof value !== "object" || value === null) return false;
    const frame = value as BitmapFrameFields;
    return typeof frame.bitmap === "object" && frame.bitmap !== null && typeof frame.bitmap.close === "function"
        && isPositiveWholeNumber(frame.widthPx) && isPositiveWholeNumber(frame.heightPx);
}

export function isGameViewPageMessage(value: unknown): value is GameViewPageMessage {
    const kind = gameViewFields(value)?.kind;
    return kind === "sendBitmaps" || kind === "presented";
}

export function isGameViewBitmapFrameMessage(value: unknown): value is GameViewBitmapFrameMessage {
    const fields = gameViewFields(value);
    return fields?.kind === "bitmapFrame" && isGameViewBitmapFrame(fields.frame);
}

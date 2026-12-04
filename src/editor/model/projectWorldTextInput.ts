import type {UiScreenRect} from "../../engine/ui/node/uiHost";

interface TextInputMessageFields {
    readonly type?: unknown;
    readonly text?: unknown;
    readonly caretRect?: unknown;
}

interface ScreenRectFields {
    readonly x?: unknown;
    readonly y?: unknown;
    readonly width?: unknown;
    readonly height?: unknown;
}

export interface TextInputStateFields {
    readonly caretRect: UiScreenRect | null;
}

const CLIPBOARD_TEXT_MESSAGE_TYPE = "clipboardText";
const TEXT_INPUT_STATE_MESSAGE_TYPE = "textInputState";
const NO_COPY_TEXT = "";

function fieldsOf(data: unknown): TextInputMessageFields {
    return typeof data === "object" && data !== null ? data as TextInputMessageFields : {};
}

function isFiniteNumber(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value);
}

function isExtent(value: unknown): value is number {
    return isFiniteNumber(value) && value >= 0;
}

function screenRectOf(value: unknown): UiScreenRect | undefined {
    if (typeof value !== "object" || value === null) return undefined;
    const {x, y, width, height} = value as ScreenRectFields;
    return isFiniteNumber(x) && isFiniteNumber(y) && isExtent(width) && isExtent(height) ? {x, y, width, height} : undefined;
}

export function clipboardTextMessageOf(data: unknown): string | undefined {
    const fields = fieldsOf(data);
    return fields.type === CLIPBOARD_TEXT_MESSAGE_TYPE && typeof fields.text === "string" ? fields.text : undefined;
}

export function textInputStateMessageOf(data: unknown): TextInputStateFields | undefined {
    const fields = fieldsOf(data);
    if (fields.type !== TEXT_INPUT_STATE_MESSAGE_TYPE) return undefined;
    if (fields.caretRect === null) return {caretRect: null};
    const caretRect = screenRectOf(fields.caretRect);
    return caretRect === undefined ? undefined : {caretRect};
}

export class ProjectWorldTextInput {
    public copyText = NO_COPY_TEXT;
    public caretRect: UiScreenRect | null = null;

    public receive(data: unknown): boolean {
        const copyText = clipboardTextMessageOf(data);
        if (copyText !== undefined) {
            this.copyText = copyText;
            return true;
        }
        const state = textInputStateMessageOf(data);
        if (state === undefined) return false;
        this.caretRect = state.caretRect;
        return true;
    }
}

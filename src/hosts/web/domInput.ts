import type {Key} from "../../engine/input/key";
import {PointerButton} from "../../engine/input/pointerButton";
import type {InputEventSink, Modifiers, PointerPosition, PointerSource} from "../../engine/input/inputEvent";
import {PointerKind} from "../../engine/input/inputEvent";
import type {CellArea} from "./cellArea";
import type {
    DomClipboardEvent,
    DomCompositionEvent,
    DomConsumable,
    DomFocusEvent,
    DomInputTarget,
    DomKeyboardEvent,
    DomListenerOptions,
    DomModifierState,
    DomPointerEvent,
    DomWheelEvent,
} from "./domInputEvents";
import {consumesKey, isImeKey, keyOf, typedText} from "./domKeys";

export interface DomInputOptions {
    readonly sink: InputEventSink;
    readonly cellArea: () => CellArea;
    readonly copyText?: () => string;
}

const CAPTURE: DomListenerOptions = {capture: true};
const CAPTURE_CANCELABLE: DomListenerOptions = {capture: true, passive: false};

const NO_CODE = "";
const MOUSE_SOURCE: PointerSource = Object.freeze({});
const TOUCH_SOURCE: PointerSource = Object.freeze({pointerKind: PointerKind.Touch});
const PEN_SOURCE: PointerSource = Object.freeze({pointerKind: PointerKind.Pen});

const BUTTON_BY_DOM_BUTTON: ReadonlyMap<number, PointerButton> = new Map([
    [PointerButton.Left, PointerButton.Left],
    [PointerButton.Middle, PointerButton.Middle],
    [PointerButton.Right, PointerButton.Right],
]);

const DOM_DELTA_LINE = 1;
const DOM_DELTA_PAGE = 2;
const WHEEL_PIXELS_PER_NOTCH = 100;
const WHEEL_LINES_PER_NOTCH = 3;
const WHEEL_PAGES_PER_NOTCH = 1;

const PLAIN_TEXT_FORMAT = "text/plain";
const NO_TEXT = "";
const NO_COMPOSITION_CARET = 0;

function codePointCount(text: string): number {
    let count = 0;
    for (const _codePoint of text) count++;
    return count;
}

function modifiersOf(event: DomModifierState): Modifiers {
    return {ctrl: event.ctrlKey, alt: event.altKey, shift: event.shiftKey, meta: event.metaKey};
}

function wheelNotches(event: DomWheelEvent): number {
    const unitsPerNotch = event.deltaMode === DOM_DELTA_LINE ? WHEEL_LINES_PER_NOTCH
        : event.deltaMode === DOM_DELTA_PAGE ? WHEEL_PAGES_PER_NOTCH
            : WHEEL_PIXELS_PER_NOTCH;
    return -event.deltaY / unitsPerNotch;
}

function pointerSourceOf(event: DomPointerEvent): PointerSource {
    if (event.pointerType === PointerKind.Touch) return TOUCH_SOURCE;
    return event.pointerType === PointerKind.Pen ? PEN_SOURCE : MOUSE_SOURCE;
}

function isExtraTouch(event: DomPointerEvent): boolean {
    return event.pointerType === PointerKind.Touch && event.isPrimary === false;
}

function cellsAlong(offset: number, extent: number, cells: number): number {
    return extent > 0 ? offset * cells / extent : 0;
}

class DomInput {
    private readonly keysByCode = new Map<string, Key>();
    private readonly buttonsHeld = new Set<PointerButton>();

    public constructor(private readonly target: DomInputTarget, private readonly options: DomInputOptions) {
    }

    // Capture phase, and every handled event stops propagating, so the game consumes its input before page listeners can act on it too.
    public install(): void {
        const target = this.target;
        target.addEventListener("keydown", this.onKeyDown, CAPTURE);
        target.addEventListener("keyup", this.onKeyUp, CAPTURE);
        target.addEventListener("pointerdown", this.onPointerDown, CAPTURE);
        target.addEventListener("pointerup", this.onPointerUp, CAPTURE);
        target.addEventListener("pointermove", this.onPointerMove, CAPTURE);
        target.addEventListener("pointercancel", this.onPointerCancel, CAPTURE);
        target.addEventListener("wheel", this.onWheel, CAPTURE_CANCELABLE);
        target.addEventListener("contextmenu", this.onContextMenu, CAPTURE);
        target.addEventListener("focusin", this.onFocusIn, CAPTURE);
        target.addEventListener("focusout", this.onFocusOut, CAPTURE);
        target.addEventListener("beforecopy", this.onBeforeCopyOrCut, CAPTURE);
        target.addEventListener("beforecut", this.onBeforeCopyOrCut, CAPTURE);
        target.addEventListener("copy", this.onCopy, CAPTURE);
        target.addEventListener("cut", this.onCut, CAPTURE);
        target.addEventListener("paste", this.onPaste, CAPTURE);
        target.addEventListener("compositionupdate", this.onCompositionUpdate, CAPTURE);
        target.addEventListener("compositionend", this.onCompositionEnd, CAPTURE);
    }

    public uninstall(): void {
        const target = this.target;
        target.removeEventListener("keydown", this.onKeyDown, CAPTURE);
        target.removeEventListener("keyup", this.onKeyUp, CAPTURE);
        target.removeEventListener("pointerdown", this.onPointerDown, CAPTURE);
        target.removeEventListener("pointerup", this.onPointerUp, CAPTURE);
        target.removeEventListener("pointermove", this.onPointerMove, CAPTURE);
        target.removeEventListener("pointercancel", this.onPointerCancel, CAPTURE);
        target.removeEventListener("wheel", this.onWheel, CAPTURE_CANCELABLE);
        target.removeEventListener("contextmenu", this.onContextMenu, CAPTURE);
        target.removeEventListener("focusin", this.onFocusIn, CAPTURE);
        target.removeEventListener("focusout", this.onFocusOut, CAPTURE);
        target.removeEventListener("beforecopy", this.onBeforeCopyOrCut, CAPTURE);
        target.removeEventListener("beforecut", this.onBeforeCopyOrCut, CAPTURE);
        target.removeEventListener("copy", this.onCopy, CAPTURE);
        target.removeEventListener("cut", this.onCut, CAPTURE);
        target.removeEventListener("paste", this.onPaste, CAPTURE);
        target.removeEventListener("compositionupdate", this.onCompositionUpdate, CAPTURE);
        target.removeEventListener("compositionend", this.onCompositionEnd, CAPTURE);
    }

    private readonly onKeyDown = (event: DomKeyboardEvent): void => {
        if (isImeKey(event)) return;
        const key = keyOf(event);
        const text = typedText(event);
        if (key === undefined && text === undefined) return;
        if (key !== undefined) {
            if (event.code !== NO_CODE) this.keysByCode.set(event.code, key);
            this.options.sink.enqueue({type: "keyDown", key, repeat: event.repeat, ...modifiersOf(event)});
            if (consumesKey(key, event)) event.preventDefault();
        }
        if (text !== undefined) {
            this.options.sink.enqueue({type: "text", text});
            event.preventDefault();
        }
        event.stopPropagation();
    };

    private readonly onKeyUp = (event: DomKeyboardEvent): void => {
        const key = this.releasedKey(event);
        if (key === undefined) return;
        if (!this.stillHeldByAnotherCode(key)) {
            this.options.sink.enqueue({type: "keyUp", key, ...modifiersOf(event)});
        }
        if (consumesKey(key, event)) event.preventDefault();
        event.stopPropagation();
    };

    private releasedKey(event: DomKeyboardEvent): Key | undefined {
        const tracked = this.keysByCode.get(event.code);
        if (tracked === undefined) return keyOf(event);
        this.keysByCode.delete(event.code);
        return tracked;
    }

    private stillHeldByAnotherCode(key: Key): boolean {
        for (const held of this.keysByCode.values()) if (held === key) return true;
        return false;
    }

    private readonly onPointerDown = (event: DomPointerEvent): void => {
        if (isExtraTouch(event)) return;
        const button = BUTTON_BY_DOM_BUTTON.get(event.button);
        if (button === undefined) return;
        this.target.setPointerCapture?.(event.pointerId);
        this.buttonsHeld.add(button);
        this.options.sink.enqueue({type: "pointerDown", button, ...this.cellPosition(event), ...modifiersOf(event), ...pointerSourceOf(event)});
        event.preventDefault();
        event.stopPropagation();
    };

    private readonly onPointerUp = (event: DomPointerEvent): void => {
        if (isExtraTouch(event)) return;
        const button = BUTTON_BY_DOM_BUTTON.get(event.button);
        if (button === undefined) return;
        this.buttonsHeld.delete(button);
        this.options.sink.enqueue({type: "pointerUp", button, ...this.cellPosition(event), ...modifiersOf(event), ...pointerSourceOf(event)});
        event.preventDefault();
        event.stopPropagation();
    };

    private readonly onPointerMove = (event: DomPointerEvent): void => {
        if (isExtraTouch(event)) return;
        this.options.sink.enqueue({type: "pointerMove", ...this.cellPosition(event), ...modifiersOf(event), ...pointerSourceOf(event)});
        event.stopPropagation();
    };

    private readonly onPointerCancel = (event: DomPointerEvent): void => {
        if (isExtraTouch(event)) return;
        const position = this.cellPosition(event);
        const modifiers = modifiersOf(event);
        const source = pointerSourceOf(event);
        for (const button of this.buttonsHeld) this.options.sink.enqueue({type: "pointerUp", button, ...position, ...modifiers, ...source});
        this.buttonsHeld.clear();
        event.stopPropagation();
    };

    private readonly onWheel = (event: DomWheelEvent): void => {
        if (event.deltaY === 0) return;
        this.options.sink.enqueue({type: "wheel", delta: wheelNotches(event), ...this.cellPosition(event), ...modifiersOf(event)});
        event.preventDefault();
        event.stopPropagation();
    };

    private readonly onContextMenu = (event: DomConsumable): void => {
        event.preventDefault();
        event.stopPropagation();
    };

    private readonly onFocusIn = (event: DomFocusEvent): void => {
        if (this.movesWithinTarget(event)) return;
        this.options.sink.enqueue({type: "focus", focused: true});
    };

    private readonly onFocusOut = (event: DomFocusEvent): void => {
        if (this.movesWithinTarget(event)) return;
        this.keysByCode.clear();
        this.buttonsHeld.clear();
        this.options.sink.enqueue({type: "focus", focused: false});
    };

    private readonly onBeforeCopyOrCut = (event: DomConsumable): void => {
        if (this.copyText().length > 0) event.preventDefault();
    };

    private readonly onCopy = (event: DomClipboardEvent): void => {
        this.answerCopy(event);
    };

    private readonly onCut = (event: DomClipboardEvent): void => {
        if (this.answerCopy(event)) this.options.sink.enqueue({type: "clipboard", command: "cut"});
    };

    private readonly onPaste = (event: DomClipboardEvent): void => {
        const text = event.clipboardData?.getData(PLAIN_TEXT_FORMAT) ?? NO_TEXT;
        if (text.length > 0) this.options.sink.enqueue({type: "paste", text});
        event.preventDefault();
        event.stopPropagation();
    };

    private readonly onCompositionUpdate = (event: DomCompositionEvent): void => {
        this.options.sink.enqueue({type: "composition", text: event.data, caret: codePointCount(event.data)});
        event.stopPropagation();
    };

    private readonly onCompositionEnd = (event: DomCompositionEvent): void => {
        this.options.sink.enqueue({type: "composition", text: NO_TEXT, caret: NO_COMPOSITION_CARET});
        if (event.data.length > 0) this.options.sink.enqueue({type: "text", text: event.data});
        event.stopPropagation();
    };

    private copyText(): string {
        return this.options.copyText?.() ?? NO_TEXT;
    }

    private answerCopy(event: DomClipboardEvent): boolean {
        const text = this.copyText();
        const clipboardData = event.clipboardData;
        if (text.length === 0 || clipboardData === null) return false;
        clipboardData.setData(PLAIN_TEXT_FORMAT, text);
        event.preventDefault();
        event.stopPropagation();
        return true;
    }

    private movesWithinTarget(event: DomFocusEvent): boolean {
        const other = event.relatedTarget;
        return other !== undefined && other !== null && this.target.contains?.(other) === true;
    }

    private cellPosition(event: {readonly clientX: number, readonly clientY: number}): PointerPosition {
        const area = this.options.cellArea();
        return {
            x: cellsAlong(event.clientX - area.left, area.width, area.columns),
            y: cellsAlong(event.clientY - area.top, area.height, area.rows),
        };
    }
}

export function installDomInput(target: DomInputTarget, options: DomInputOptions): () => void {
    const input = new DomInput(target, options);
    input.install();
    return () => input.uninstall();
}

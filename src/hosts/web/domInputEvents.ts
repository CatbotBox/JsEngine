export interface DomListenerOptions {
    readonly capture?: boolean;
    readonly passive?: boolean;
}

export interface DomModifierState {
    readonly ctrlKey: boolean;
    readonly altKey: boolean;
    readonly shiftKey: boolean;
    readonly metaKey: boolean;
}

export interface DomConsumable {
    preventDefault(): void;
    stopPropagation(): void;
}

export interface DomKeyboardEvent extends DomModifierState, DomConsumable {
    readonly key: string;
    readonly code: string;
    readonly repeat: boolean;
    readonly isComposing?: boolean;
    readonly keyCode?: number;
}

export interface DomDataTransfer {
    getData(format: string): string;
    setData(format: string, data: string): void;
}

export interface DomClipboardEvent extends DomConsumable {
    readonly clipboardData: DomDataTransfer | null;
}

export interface DomCompositionEvent {
    readonly data: string;
    stopPropagation(): void;
}

export interface DomTextInputEvent {
    readonly inputType: string;
    readonly data: string | null;
    readonly isComposing: boolean;
}

export interface DomFocusEvent {
    readonly relatedTarget?: unknown;
}

export interface DomPointerEvent extends DomModifierState, DomConsumable {
    readonly button: number;
    readonly pointerId: number;
    readonly pointerType?: string;
    readonly isPrimary?: boolean;
    readonly clientX: number;
    readonly clientY: number;
}

export interface DomWheelEvent extends DomModifierState, DomConsumable {
    readonly deltaY: number;
    readonly deltaMode: number;
    readonly clientX: number;
    readonly clientY: number;
}

export interface DomInputEventMap {
    keydown: DomKeyboardEvent;
    keyup: DomKeyboardEvent;
    pointerdown: DomPointerEvent;
    pointerup: DomPointerEvent;
    pointermove: DomPointerEvent;
    pointercancel: DomPointerEvent;
    wheel: DomWheelEvent;
    contextmenu: DomConsumable;
    focusin: DomFocusEvent;
    focusout: DomFocusEvent;
    beforecopy: DomConsumable;
    beforecut: DomConsumable;
    copy: DomClipboardEvent;
    cut: DomClipboardEvent;
    paste: DomClipboardEvent;
    compositionupdate: DomCompositionEvent;
    compositionend: DomCompositionEvent;
    input: DomTextInputEvent;
}

export interface DomInputTarget {
    addEventListener<K extends keyof DomInputEventMap>(type: K, listener: (event: DomInputEventMap[K]) => void, options?: DomListenerOptions): void;
    removeEventListener<K extends keyof DomInputEventMap>(type: K, listener: (event: DomInputEventMap[K]) => void, options?: DomListenerOptions): void;
    setPointerCapture?(pointerId: number): void;
    contains?(other: unknown): boolean;
}

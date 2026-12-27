import type {UiScreenRect} from "../../engine/ui/node/uiHost";
import type {UiPointerShape} from "../../engine/ui/input/uiPointerShape";
import type {CellArea} from "./cellArea";
import {writeToPageClipboard} from "./pageClipboard";
import type {PageUiHost} from "./worldWorkerPage";

export interface DomUiHostDisplay {
    cellArea(): CellArea;
    focus(): void;
    setCursor(cursor: string): void;
}

export interface ClientRect {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
}

export const CSS_CURSOR_OF_SHAPE: Readonly<Record<UiPointerShape, string>> = {
    default: "default",
    text: "text",
    pointer: "pointer",
    resize: "nwse-resize",
    columnResize: "col-resize",
    rowResize: "row-resize",
};

const NO_TEXT = "";
const OUT_OF_TAB_ORDER = -1;
const MIN_TEXT_AREA_PX = 1;
const NO_SCROLL_ON_FOCUS: FocusOptions = {preventScroll: true};
const CAPTURE: AddEventListenerOptions = {capture: true};
const TEXT_AREA_STYLE: Partial<CSSStyleDeclaration> = {
    position: "fixed",
    opacity: "0",
    padding: "0",
    margin: "0",
    border: "0",
    outline: "none",
    resize: "none",
    overflow: "hidden",
    whiteSpace: "pre",
    pointerEvents: "none",
    background: "transparent",
    color: "transparent",
    caretColor: "transparent",
    zIndex: "-1",
};

function pxPerUnit(extentPx: number, units: number): number {
    return units > 0 ? extentPx / units : 0;
}

export function caretClientRect(caret: UiScreenRect, area: CellArea): ClientRect {
    const unitWidthPx = pxPerUnit(area.width, area.columns), unitHeightPx = pxPerUnit(area.height, area.rows);
    return {
        left: area.left + caret.x * unitWidthPx,
        top: area.top + caret.y * unitHeightPx,
        width: caret.width * unitWidthPx,
        height: caret.height * unitHeightPx,
    };
}

function px(value: number): string {
    return `${Math.max(MIN_TEXT_AREA_PX, value)}px`;
}

export class DomUiHost implements PageUiHost {
    private _copyText = NO_TEXT;
    private textArea: HTMLTextAreaElement | undefined;
    private active = false;
    private composing = false;

    public constructor(private readonly container: HTMLElement, private readonly display: DomUiHostDisplay) {
    }

    public get copyText(): string {
        return this._copyText;
    }

    public setCopyText(text: string): void {
        this._copyText = text;
    }

    public writeClipboardText(text: string): Promise<boolean> {
        return writeToPageClipboard(this.container.ownerDocument, text, copy => {
            const formerCopyText = this._copyText;
            this._copyText = text;
            try {
                return copy();
            } finally {
                this._copyText = formerCopyText;
            }
        });
    }

    public setPointerShape(shape: UiPointerShape): void {
        this.display.setCursor(CSS_CURSOR_OF_SHAPE[shape]);
    }

    public setTextInput(caretRect: UiScreenRect | null): void {
        if (caretRect === null) {
            this.deactivate();
            return;
        }
        const textArea = this.textArea ??= this.createTextArea();
        this.place(textArea, caretClientRect(caretRect, this.display.cellArea()));
        this.active = true;
        if (this.container.contains(this.container.ownerDocument.activeElement)) this.focusTextArea(textArea);
    }

    public dispose(): void {
        const textArea = this.textArea;
        if (textArea === undefined) return;
        this.textArea = undefined;
        this.active = false;
        this.container.removeEventListener("input", this.emptyUnlessComposing, CAPTURE);
        this.container.removeEventListener("compositionstart", this.startComposition, CAPTURE);
        this.container.removeEventListener("compositionend", this.endComposition, CAPTURE);
        this.container.removeEventListener("focusin", this.keepKeyboardOnTextArea, CAPTURE);
        this.container.ownerDocument.removeEventListener("pointerdown", this.commitComposition, CAPTURE);
        textArea.remove();
    }

    private deactivate(): void {
        if (!this.active) return;
        this.active = false;
        const textArea = this.textArea!;
        textArea.value = NO_TEXT;
        if (textArea.ownerDocument.activeElement === textArea) this.display.focus();
    }

    private createTextArea(): HTMLTextAreaElement {
        const textArea = this.container.ownerDocument.createElement("textarea");
        textArea.tabIndex = OUT_OF_TAB_ORDER;
        textArea.autocomplete = "off";
        textArea.spellcheck = false;
        textArea.setAttribute("autocapitalize", "off");
        textArea.setAttribute("autocorrect", "off");
        Object.assign(textArea.style, TEXT_AREA_STYLE);
        const container = this.container;
        container.addEventListener("input", this.emptyUnlessComposing, CAPTURE);
        container.addEventListener("compositionstart", this.startComposition, CAPTURE);
        container.addEventListener("compositionend", this.endComposition, CAPTURE);
        container.addEventListener("focusin", this.keepKeyboardOnTextArea, CAPTURE);
        container.ownerDocument.addEventListener("pointerdown", this.commitComposition, CAPTURE);
        container.append(textArea);
        return textArea;
    }

    private place(textArea: HTMLTextAreaElement, rect: ClientRect): void {
        const style = textArea.style;
        style.left = `${rect.left}px`;
        style.top = `${rect.top}px`;
        style.width = px(rect.width);
        style.height = px(rect.height);
        style.fontSize = px(rect.height);
        style.lineHeight = px(rect.height);
    }

    private focusTextArea(textArea: HTMLTextAreaElement): void {
        if (textArea.ownerDocument.activeElement !== textArea) textArea.focus(NO_SCROLL_ON_FOCUS);
    }

    private readonly keepKeyboardOnTextArea = (event: FocusEvent): void => {
        const textArea = this.textArea;
        if (this.active && textArea !== undefined && event.target !== textArea) this.focusTextArea(textArea);
    };

    private readonly emptyUnlessComposing = (event: Event): void => {
        if (!(event as InputEvent).isComposing) this.empty();
    };

    private readonly startComposition = (): void => {
        this.composing = true;
    };

    private readonly endComposition = (): void => {
        this.composing = false;
        this.empty();
    };

    private readonly commitComposition = (): void => {
        if (this.active && this.composing) this.display.focus();
    };

    private readonly empty = (): void => {
        if (this.textArea !== undefined) this.textArea.value = NO_TEXT;
    };
}

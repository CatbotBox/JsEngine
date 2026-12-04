import {UiHost} from "../../engine/ui/node/uiHost";
import type {UiClipboardHost, UiScreenRect, UiTextInputState} from "../../engine/ui/node/uiHost";
import {appScreenRectOf} from "./projectViewPointer";
import type {ProjectViewArea} from "./projectViewPointer";
import type {ProjectWorldTextInput} from "./projectWorldTextInput";

export interface NestedTextInputFrame {
    readonly focused: boolean;
    readonly areaOrNone: ProjectViewArea | undefined;
    readonly textInputOrNone: ProjectWorldTextInput | undefined;
}

const NO_COPY_TEXT = "";
const NO_CARET = null;

function sameCaret(a: UiScreenRect | null, b: UiScreenRect | null): boolean {
    if (a === null || b === null) return a === b;
    return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

function appCaretOf(caret: UiScreenRect | null, areaOrNone: ProjectViewArea | undefined): UiScreenRect | null {
    if (caret === null || areaOrNone === undefined) return NO_CARET;
    return appScreenRectOf(areaOrNone, caret) ?? NO_CARET;
}

export class ProjectWorldHostRelay {
    private _outer: UiHost | undefined;
    private _relayed: UiHost | undefined;
    private _ownCopyText = NO_COPY_TEXT;
    private _ownCaret: UiScreenRect | null = NO_CARET;
    private _shownCopyText = NO_COPY_TEXT;
    private _shownCaret: UiScreenRect | null = NO_CARET;
    private _relayingNested = false;

    public relayedHost(host: UiHost): UiHost {
        if (host === this._relayed) return host;
        this._outer = host;
        this._ownCopyText = this._shownCopyText = NO_COPY_TEXT;
        this._ownCaret = this._shownCaret = NO_CARET;
        this._relayingNested = false;
        const clipboard = host.clipboard, textInput = host.textInput;
        return this._relayed = new UiHost({
            clipboard: clipboard === undefined ? undefined : this.relayedClipboard(clipboard),
            textInput: textInput === undefined ? undefined : {setActive: state => this.ownTextInput(state)},
            pointerShape: host.showsPointerShape ? shape => host.pointerShape(shape) : undefined,
        });
    }

    public relay(frame: NestedTextInputFrame): void {
        const nested = frame.focused ? frame.textInputOrNone : undefined;
        this._relayingNested = nested !== undefined;
        if (nested === undefined) this.show(this._ownCopyText, this._ownCaret);
        else this.show(nested.copyText, appCaretOf(nested.caretRect, frame.areaOrNone));
    }

    public restoredHost(current: UiHost): UiHost {
        const outer = this._outer;
        if (current !== this._relayed || outer === undefined) return current;
        this._relayingNested = false;
        this.show(this._ownCopyText, this._ownCaret);
        this._outer = this._relayed = undefined;
        return outer;
    }

    private relayedClipboard(clipboard: UiClipboardHost): UiClipboardHost {
        return {
            nativeEvents: clipboard.nativeEvents,
            writeText: clipboard.writeText === undefined ? undefined : text => clipboard.writeText?.(text),
            setCopyText: clipboard.setCopyText === undefined ? undefined : text => this.ownCopyText(text),
        };
    }

    private ownCopyText(text: string): void {
        this._ownCopyText = text;
        if (!this._relayingNested) this.showCopyText(text);
    }

    private ownTextInput(state: UiTextInputState | null): void {
        this._ownCaret = state?.caretRect ?? NO_CARET;
        if (!this._relayingNested) this.showCaret(this._ownCaret);
    }

    private show(copyText: string, caret: UiScreenRect | null): void {
        this.showCopyText(copyText);
        this.showCaret(caret);
    }

    private showCopyText(text: string): void {
        if (text === this._shownCopyText) return;
        this._shownCopyText = text;
        this._outer?.clipboard?.setCopyText?.(text);
    }

    private showCaret(caret: UiScreenRect | null): void {
        if (sameCaret(caret, this._shownCaret)) return;
        this._shownCaret = caret;
        this._outer?.textInput?.setActive(caret === null ? null : {caretRect: caret});
    }
}

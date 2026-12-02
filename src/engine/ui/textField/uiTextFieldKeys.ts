import type {Entity, World} from "../../core";
import type {ClipboardCommand, KeyDownEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import type {TextEditing} from "../text/textEditing";
import {UiTextFieldClipboard} from "./uiTextFieldClipboard";
import {UiTextFieldEdit} from "./uiTextFieldEdit";

const CONSUMED = true;
const NOT_CONSUMED = false;

function isPlain(event: KeyDownEvent): boolean {
    return !event.ctrl && !event.alt && !event.meta;
}

function isCtrlChord(event: KeyDownEvent): boolean {
    return event.ctrl && !event.alt && !event.meta;
}

function applyEditingChord(editing: TextEditing, event: KeyDownEvent): boolean {
    switch (event.key) {
        case Key.Left:
            editing.moveWordLeft(event.shift);
            return CONSUMED;
        case Key.Right:
            editing.moveWordRight(event.shift);
            return CONSUMED;
        case Key.A:
            if (event.shift) return NOT_CONSUMED;
            editing.selectAll();
            return CONSUMED;
        case Key.Z:
            if (event.shift) editing.redo();
            else editing.undo();
            return CONSUMED;
        case Key.Y:
            if (event.shift) return NOT_CONSUMED;
            editing.redo();
            return CONSUMED;
        default:
            return NOT_CONSUMED;
    }
}

function applyPlainKey(editing: TextEditing, event: KeyDownEvent): void {
    switch (event.key) {
        case Key.Left:
            editing.moveLeft(event.shift);
            break;
        case Key.Right:
            editing.moveRight(event.shift);
            break;
        case Key.Home:
            editing.moveHome(event.shift);
            break;
        case Key.End:
            editing.moveEnd(event.shift);
            break;
        case Key.Backspace:
            editing.backspace();
            break;
        case Key.Delete:
            editing.deleteForward();
            break;
    }
}

export class UiTextFieldKeys {
    private readonly _edit: UiTextFieldEdit;
    private readonly _clipboard: UiTextFieldClipboard;

    public constructor(world: World) {
        this._edit = new UiTextFieldEdit(world);
        this._clipboard = new UiTextFieldClipboard(world);
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        if (!isPlain(event) && !isCtrlChord(event)) return NOT_CONSUMED;
        const editing = this.openEditable(focused);
        if (editing === undefined) return NOT_CONSUMED;
        const consumed = isCtrlChord(event) ? this.applyCtrlChord(editing, event) : this.applyPlain(editing, event);
        this._edit.close();
        return consumed;
    }

    public typed(text: string, focused: Entity): boolean {
        const editing = this.openEditable(focused);
        if (editing === undefined) return NOT_CONSUMED;
        editing.insert(text);
        this._edit.close();
        return CONSUMED;
    }

    public pasted(text: string, focused: Entity): boolean {
        const editing = this.openEditable(focused);
        if (editing === undefined) return NOT_CONSUMED;
        editing.paste(text);
        this._edit.close();
        return CONSUMED;
    }

    public clipboardCommand(command: ClipboardCommand, focused: Entity): boolean {
        const editing = this.openEditable(focused);
        if (editing === undefined) return NOT_CONSUMED;
        if (command === "cut") editing.deleteSelection();
        this._edit.close();
        return CONSUMED;
    }

    public composed(preedit: string, caret: number, focused: Entity): boolean {
        if (this.openEditable(focused) === undefined) return NOT_CONSUMED;
        this._edit.compose(preedit, caret);
        this._edit.close();
        return CONSUMED;
    }

    private openEditable(focused: Entity): TextEditing | undefined {
        const editing = this._edit.open(focused);
        if (editing === undefined || !this._edit.disabled) return editing;
        this._edit.close();
        return undefined;
    }

    private applyCtrlChord(editing: TextEditing, event: KeyDownEvent): boolean {
        if (event.shift) return applyEditingChord(editing, event);
        switch (event.key) {
            case Key.C:
                return this._clipboard.copy(editing);
            case Key.X:
                return this._clipboard.cut(editing);
            case Key.V:
                return this._clipboard.paste(editing);
            default:
                return applyEditingChord(editing, event);
        }
    }

    private applyPlain(editing: TextEditing, event: KeyDownEvent): boolean {
        if (event.key === Key.Enter) this._edit.submit();
        else if (event.key === Key.Escape) return this.escape();
        else applyPlainKey(editing, event);
        return CONSUMED;
    }

    private escape(): boolean {
        if (!this._edit.composing) return this._edit.cancel();
        this._edit.endComposition();
        return CONSUMED;
    }
}

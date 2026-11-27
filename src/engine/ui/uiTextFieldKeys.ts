import type {Entity, World} from "../core";
import type {KeyDownEvent} from "../input/inputEvent";
import {Key} from "../input/key";
import type {TextEditing} from "./text/textEditing";
import {UiTextFieldEdit} from "./uiTextFieldEdit";

const CONSUMED = true;
const NOT_CONSUMED = false;

function isPlain(event: KeyDownEvent): boolean {
    return !event.ctrl && !event.alt && !event.meta;
}

function isCtrlChord(event: KeyDownEvent): boolean {
    return event.ctrl && !event.alt && !event.meta;
}

function applyCtrlChord(editing: TextEditing, event: KeyDownEvent): boolean {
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

    public constructor(world: World) {
        this._edit = new UiTextFieldEdit(world);
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        if (!isPlain(event) && !isCtrlChord(event)) return NOT_CONSUMED;
        const editing = this.openEditable(focused);
        if (editing === undefined) return NOT_CONSUMED;
        const consumed = isCtrlChord(event) ? applyCtrlChord(editing, event) : this.applyPlain(editing, event);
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

    private openEditable(focused: Entity): TextEditing | undefined {
        const editing = this._edit.open(focused);
        if (editing === undefined || !this._edit.disabled) return editing;
        this._edit.close();
        return undefined;
    }

    private applyPlain(editing: TextEditing, event: KeyDownEvent): boolean {
        if (event.key === Key.Enter) this._edit.submit();
        else if (event.key === Key.Escape) return this._edit.cancel();
        else applyPlainKey(editing, event);
        return CONSUMED;
    }
}

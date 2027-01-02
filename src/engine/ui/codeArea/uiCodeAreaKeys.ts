import {NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import type {InputEvent, KeyDownEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import type {UiKeyboardTaker, UiKeyHandler} from "../input/uiKeyHandlers";
import {isTabTraversal} from "../input/uiTabOrder";
import {UiTextFieldEdit} from "../textField/uiTextFieldEdit";
import {UiTextFieldKeys} from "../textField/uiTextFieldKeys";
import {CodeEditing} from "./codeEditing";
import {UiCodeArea} from "./uiCodeArea";
import {UiCodeAreaState} from "./uiCodeAreaState";

const CONSUMED = true;
const NOT_CONSUMED = false;
const ONE_LINE = 1;
const DEFAULT_LINE_COMMENT = "//";

export class UiCodeAreaKeys implements UiKeyHandler, UiKeyboardTaker {
    private readonly _edit: UiTextFieldEdit;
    private readonly _fieldKeys: UiTextFieldKeys;
    private _takenFor: Entity = NULL_ENTITY;

    public constructor(private readonly _world: World) {
        this._edit = new UiTextFieldEdit(_world);
        this._fieldKeys = new UiTextFieldKeys(_world);
    }

    public ownerOf(focused: Entity): Entity {
        return this.isCodeArea(focused) ? focused : NULL_ENTITY;
    }

    public isCodeArea(entity: Entity): boolean {
        const {entityManager} = this._world;
        return entity !== NULL_ENTITY && entityManager.exists(entity) && entityManager.hasComponent(entity, UiCodeArea);
    }

    public takeFor(focused: Entity): this {
        this._takenFor = focused;
        return this;
    }

    public take(event: InputEvent): boolean {
        const focused = this._takenFor;
        switch (event.type) {
            case "keyDown":
                return this.keyDown(event, focused) || this._fieldKeys.keyDown(event, focused);
            case "text":
                return this._fieldKeys.typed(event.text, focused);
            case "paste":
                return this._fieldKeys.pasted(event.text, focused);
            case "clipboard":
                return this._fieldKeys.clipboardCommand(event.command, focused);
            case "composition":
                return this._fieldKeys.composed(event.text, event.caret, focused);
            default:
                return NOT_CONSUMED;
        }
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        if (event.alt || event.meta || !this.isCodeArea(focused)) return NOT_CONSUMED;
        const editing = this._edit.open(focused);
        if (editing === undefined) return NOT_CONSUMED;
        const consumed = editing instanceof CodeEditing && this.apply(editing, event, focused);
        this._edit.close();
        return consumed;
    }

    private apply(editing: CodeEditing, event: KeyDownEvent, focused: Entity): boolean {
        const {ctrl, shift} = event, mayChange = !this._edit.disabled;
        if (isTabTraversal(event)) {
            if (mayChange) void (shift ? editing.outdent() : editing.indent());
            return CONSUMED;
        }
        switch (event.key) {
            case Key.Enter:
                if (ctrl || this._edit.composing) return NOT_CONSUMED;
                if (mayChange) editing.insertLineBreak();
                return CONSUMED;
            case Key.Escape:
                if (this._edit.composing) return NOT_CONSUMED;
                editing.collapse();
                return CONSUMED;
            case Key.Slash:
                if (!ctrl) return NOT_CONSUMED;
                if (mayChange) editing.toggleLineComment(this._world.entityManager.getComponent<UiCodeArea>(focused, UiCodeArea)?.language?.lineComment ?? DEFAULT_LINE_COMMENT);
                return CONSUMED;
            case Key.Up:
                return !ctrl && this.moveLines(editing, focused, -ONE_LINE, shift);
            case Key.Down:
                return !ctrl && this.moveLines(editing, focused, ONE_LINE, shift);
            case Key.PageUp:
                return !ctrl && this.moveLines(editing, focused, -this.pageOf(focused), shift);
            case Key.PageDown:
                return !ctrl && this.moveLines(editing, focused, this.pageOf(focused), shift);
            case Key.Home:
                if (ctrl) editing.moveHome(shift);
                else editing.moveToIndentOrLineStart(shift);
                return CONSUMED;
            case Key.End:
                if (ctrl) editing.moveEnd(shift);
                else this.moveToLineEnd(editing, focused, shift);
                return CONSUMED;
            default:
                return NOT_CONSUMED;
        }
    }

    private stateOf(focused: Entity, editing: CodeEditing): UiCodeAreaState {
        const {entityManager} = this._world, state = entityManager.getComponent<UiCodeAreaState>(focused, UiCodeAreaState)!;
        state.layout.follow(editing.text, editing.codePoints, entityManager.getComponent<UiCodeArea>(focused, UiCodeArea)?.language);
        return state;
    }

    private pageOf(focused: Entity): number {
        return Math.max(ONE_LINE, (this._world.entityManager.getComponent<UiCodeAreaState>(focused, UiCodeAreaState)?.shownLines ?? ONE_LINE) - ONE_LINE);
    }

    private moveToLineEnd(editing: CodeEditing, focused: Entity, extend: boolean): void {
        const {layout} = this.stateOf(focused, editing);
        editing.placeCaretAt(layout.endOf(layout.lineOf(editing.caret)), extend);
    }

    private moveLines(editing: CodeEditing, focused: Entity, lines: number, extend: boolean): boolean {
        const state = this.stateOf(focused, editing), {layout} = state, {line, column} = layout.placeOf(editing.caret), goal = state.goalCaret === editing.caret ? state.goalColumn : column, target = line + lines;
        const isOneStep = Math.abs(lines) === ONE_LINE;
        if (isOneStep && target < 0) editing.moveHome(extend);
        else if (isOneStep && target >= layout.lineCount) editing.moveEnd(extend);
        else editing.placeCaretAt(layout.indexAt(target, goal), extend);
        state.goalColumn = goal;
        state.goalCaret = editing.caret;
        return CONSUMED;
    }
}

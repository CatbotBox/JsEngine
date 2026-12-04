import {NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import type {KeyDownEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import type {UiKeyHandler} from "../input/uiKeyHandlers";
import {UiContentBox} from "../node/uiContentBox";
import {measuredContentOf} from "../node/uiEntityContent";
import {uiTextMetricsOf} from "../node/uiLayoutHooks";
import {UiTextFieldEdit} from "../textField/uiTextFieldEdit";
import {UiTextFieldState} from "../textField/uiTextFieldState";
import {clampedLine, indexNearUnitsOnLine, lineEndOf, lineOfIndex, storeLineStarts, unitsBeforeIndex, verticalMoveTarget} from "./textAreaLines";
import {wholeRowsIn} from "./textAreaScroll";
import {installMultiLineEditing} from "./textAreaEditing";
import {MultiLineTextEditing} from "./multiLineTextEditing";
import {UiTextArea} from "./uiTextArea";
import {UiTextAreaState} from "./uiTextAreaState";

const CONSUMED = true;
const NOT_CONSUMED = false;
const ONE_LINE = 1;
const LINE_UP = -ONE_LINE;
const LINE_DOWN = ONE_LINE;

export class UiTextAreaKeys implements UiKeyHandler {
    private readonly _edit: UiTextFieldEdit;
    private readonly _content = new UiContentBox();
    private readonly _starts: number[] = [];
    private readonly _offsets: number[] = [];

    public constructor(private readonly _world: World) {
        this._edit = new UiTextFieldEdit(_world);
    }

    public ownerOf(focused: Entity): Entity {
        return this.isTextArea(focused) ? focused : NULL_ENTITY;
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        if (event.alt || event.meta || !this.isTextArea(focused)) return NOT_CONSUMED;
        const state = this._world.entityManager.getComponent<UiTextFieldState>(focused, UiTextFieldState);
        if (state === undefined) return NOT_CONSUMED;
        installMultiLineEditing(state);
        const editing = this._edit.open(focused);
        if (editing === undefined) return NOT_CONSUMED;
        const consumed = editing instanceof MultiLineTextEditing && !this._edit.disabled && this.apply(editing, event, focused);
        this._edit.close();
        return consumed;
    }

    private isTextArea(entity: Entity): boolean {
        const entityManager = this._world.entityManager;
        return entity !== NULL_ENTITY && entityManager.exists(entity) && entityManager.hasComponent(entity, UiTextArea);
    }

    private apply(editing: MultiLineTextEditing, event: KeyDownEvent, focused: Entity): boolean {
        switch (event.key) {
            case Key.Enter:
                if (event.ctrl) this._edit.submit();
                else if (!this._edit.composing) editing.insertLineBreak();
                return CONSUMED;
            case Key.Up:
                return !event.ctrl && this.moveLines(editing, focused, LINE_UP, event.shift);
            case Key.Down:
                return !event.ctrl && this.moveLines(editing, focused, LINE_DOWN, event.shift);
            case Key.PageUp:
                return !event.ctrl && this.moveLines(editing, focused, -this.visibleRowsOf(focused), event.shift);
            case Key.PageDown:
                return !event.ctrl && this.moveLines(editing, focused, this.visibleRowsOf(focused), event.shift);
            case Key.Home:
                if (event.ctrl) editing.moveHome(event.shift);
                else editing.placeCaretAt(this.lineStartOf(editing), event.shift);
                return CONSUMED;
            case Key.End:
                if (event.ctrl) editing.moveEnd(event.shift);
                else editing.placeCaretAt(this.lineEndOf(editing), event.shift);
                return CONSUMED;
            default:
                return NOT_CONSUMED;
        }
    }

    private lineStartOf(editing: MultiLineTextEditing): number {
        const starts = storeLineStarts(editing.codePoints, this._starts);
        return starts[lineOfIndex(starts, editing.caret)];
    }

    private lineEndOf(editing: MultiLineTextEditing): number {
        const starts = storeLineStarts(editing.codePoints, this._starts);
        return lineEndOf(editing.codePoints, starts, lineOfIndex(starts, editing.caret));
    }

    private visibleRowsOf(entity: Entity): number {
        return wholeRowsIn(measuredContentOf(this._world.entityManager, entity, this._content).height);
    }

    private moveLines(editing: MultiLineTextEditing, focused: Entity, lineDelta: number, extend: boolean): boolean {
        const area = this._world.entityManager.getComponent<UiTextAreaState>(focused, UiTextAreaState);
        if (area === undefined) return NOT_CONSUMED;
        const metrics = uiTextMetricsOf(this._world), codePoints = editing.codePoints, caret = editing.caret;
        const starts = storeLineStarts(codePoints, this._starts);
        const line = lineOfIndex(starts, caret);
        const goalUnits = area.goalCaret === caret ? area.goalUnits : unitsBeforeIndex(codePoints, starts[line], caret, metrics);
        const target = Math.abs(lineDelta) === ONE_LINE
            ? verticalMoveTarget(codePoints, starts, caret, goalUnits, lineDelta, metrics, this._offsets)
            : indexNearUnitsOnLine(codePoints, starts, clampedLine(starts, line + lineDelta), goalUnits, metrics, this._offsets);
        editing.placeCaretAt(target, extend);
        area.goalUnits = goalUnits;
        area.goalCaret = target;
        return CONSUMED;
    }
}

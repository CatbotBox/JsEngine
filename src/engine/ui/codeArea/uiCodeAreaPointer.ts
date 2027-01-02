import type {Entity, World} from "../../core";
import {pointerRowsFrom, pointerUnitsFrom} from "../input/uiPointerUnits";
import {UiContentBox} from "../node/uiContentBox";
import {measuredContentOf} from "../node/uiEntityContent";
import {COLLAPSE_SELECTION, EXTEND_SELECTION} from "../text/textEditing";
import type {CodeEditing} from "./codeEditing";
import type {CodeLayout} from "./codeLayout";
import {gutterColumns} from "./uiCodeAreaDraw";

export class UiCodeAreaPointer {
    private readonly _content = new UiContentBox();

    public constructor(private readonly _world: World) {
    }

    public placeCaret(entity: Entity, editing: CodeEditing, layout: CodeLayout, x: number, y: number, extend: boolean): void {
        editing.placeCaretAt(this.indexAt(entity, layout, x, y), extend);
    }

    public selectWord(entity: Entity, editing: CodeEditing, layout: CodeLayout, x: number, y: number): void {
        const index = this.indexAt(entity, layout, x, y), line = layout.lineOf(index), start = layout.startOf(line), end = layout.endOf(line);
        if (start === end) {
            editing.placeCaretAt(start, COLLAPSE_SELECTION);
            return;
        }
        editing.selectWordAt(Math.min(index, end - 1));
        const {selectionStart, selectionEnd} = editing;
        editing.placeCaretAt(Math.max(selectionStart, start), COLLAPSE_SELECTION);
        editing.placeCaretAt(Math.min(selectionEnd, end), EXTEND_SELECTION);
    }

    private indexAt(entity: Entity, layout: CodeLayout, x: number, y: number): number {
        const content = measuredContentOf(this._world.entityManager, entity, this._content);
        const line = Math.floor(pointerRowsFrom(this._world, entity, content.top, y));
        return layout.indexAt(line, pointerUnitsFrom(this._world, entity, content.left + gutterColumns(layout.lineCount), x));
    }
}

import type {Entity, World} from "../../core";
import {devicePosition} from "../input/uiPointerNodes";
import {pointerUnitsFrom} from "../input/uiPointerUnits";
import {UiContentBox} from "../node/uiContentBox";
import {measuredContentOf} from "../node/uiEntityContent";
import {uiTextMetricsOf} from "../node/uiLayoutHooks";
import {UiScaleSnapping} from "../node/uiScaleSnapping";
import {snappedUiEdge} from "../node/uiSnapping";
import {NOT_IN_TREE, UiTreeIndex} from "../node/uiTreeIndex";
import {glyphIndexAtUnits} from "../text/glyphOffsets";
import {clampedFieldScroll} from "../text/textFieldGeometry";
import {visibleTextUnits} from "../text/textMetrics";
import type {TextEditing} from "../text/textEditing";
import {COLLAPSE_SELECTION, EXTEND_SELECTION} from "../text/textEditing";
import {clampedLine, indexNearUnitsOnLine, lineEndOf, storeLineOffsets, storeLineStarts, widestLineUnits} from "./textAreaLines";
import {clampedScrollRows, wholeRowsIn} from "./textAreaScroll";
import {UiTextAreaState} from "./uiTextAreaState";

const DEFAULT_SCALE = 1;
const NO_SCROLL = 0;

function pointerRowsFrom(world: World, entity: Entity, topUnits: number, pointerY: number): number {
    const resources = world.resources;
    const tree = resources.tryGet(UiTreeIndex);
    const node = tree?.indexOf(entity) ?? NOT_IN_TREE;
    const scale = node === NOT_IN_TREE ? DEFAULT_SCALE : tree!.rootScaleOf(node);
    const unitY = resources.getOrCreate(UiScaleSnapping).deviceUnitsPerUiUnitY(scale);
    return (devicePosition(pointerY, unitY) - snappedUiEdge(topUnits, unitY)) / unitY;
}

export class UiTextAreaPointer {
    private readonly _content = new UiContentBox();
    private readonly _starts: number[] = [];
    private readonly _offsets: number[] = [];
    private _line = 0;
    private _units = 0;

    public constructor(private readonly _world: World) {
    }

    public placeCaret(entity: Entity, editing: TextEditing, x: number, y: number, extend: boolean): void {
        this.locate(entity, editing.codePoints, x, y);
        editing.placeCaretAt(indexNearUnitsOnLine(editing.codePoints, this._starts, this._line, this._units, uiTextMetricsOf(this._world), this._offsets), extend);
    }

    public selectWord(entity: Entity, editing: TextEditing, x: number, y: number): void {
        const codePoints = editing.codePoints;
        this.locate(entity, codePoints, x, y);
        const start = this._starts[this._line], end = lineEndOf(codePoints, this._starts, this._line);
        if (end === start) {
            editing.placeCaretAt(start, COLLAPSE_SELECTION);
            return;
        }
        const offsets = storeLineOffsets(codePoints, start, end, uiTextMetricsOf(this._world), this._offsets);
        editing.selectWordAt(start + glyphIndexAtUnits(offsets, this._units));
        const anchor = Math.max(editing.selectionStart, start), caret = Math.min(editing.selectionEnd, end);
        editing.placeCaretAt(anchor, COLLAPSE_SELECTION);
        editing.placeCaretAt(caret, EXTEND_SELECTION);
    }

    private locate(entity: Entity, codePoints: readonly number[], x: number, y: number): void {
        const world = this._world, metrics = uiTextMetricsOf(world);
        const content = measuredContentOf(world.entityManager, entity, this._content);
        const scroll = world.entityManager.getComponent<UiTextAreaState>(entity, UiTextAreaState);
        const starts = storeLineStarts(codePoints, this._starts);
        const scrollRows = clampedScrollRows(scroll?.scrollRows ?? NO_SCROLL, starts.length, wholeRowsIn(content.height));
        const scrollUnits = clampedFieldScroll(scroll?.scrollUnits ?? NO_SCROLL, widestLineUnits(codePoints, starts, metrics), visibleTextUnits(content.width, metrics), metrics.caretUnits);
        this._line = clampedLine(starts, Math.floor(pointerRowsFrom(world, entity, content.top, y)) + scrollRows);
        this._units = pointerUnitsFrom(world, entity, content.left, x) + scrollUnits;
    }
}

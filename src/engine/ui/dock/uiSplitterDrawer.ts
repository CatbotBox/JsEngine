import {EntityQuery} from "../../core";
import type {Entity} from "../../core";
import type {WorldSource} from "../../core/worldSource";
import {TextColor} from "../../rendering/textColor";
import type {UiDirection} from "../layout/flexStyle";
import {codeUnitLength} from "../text/codePoints";
import {glyphColumnsOf, lineWidthUnits, wholeColumnsIn} from "../text/textColumns";
import {COLUMN_METRICS} from "../text/textMetrics";
import type {UiContentBox} from "../node/uiContentBox";
import type {UiContentDrawer} from "../node/uiContentDrawers";
import type {UiDrawList} from "../node/uiDrawList";
import {UiSplit} from "./uiSplit";
import {childSpansAlong, inFlowChildrenOf} from "./uiSplitChildren";
import {UiSplitState} from "./uiSplitState";
import {builtInUiSplitTheme, splitThemeOf} from "./uiSplitTheme";
import {UiThemeWatch} from "../uiThemeWatch";
import type {UiSplitTheme} from "./uiSplitTheme";
import {NOT_IN_TREE} from "../node/uiTreeIndex";
import type {UiTreeIndex} from "../node/uiTreeIndex";
import {HALF} from "../../math/units";

const INCLUDE_DISABLED = true;
const NO_COLUMNS = 0;
const GLYPH_ROWS = 1;
const DRAWN_SPLIT_COMPONENTS = {split: UiSplit, state: UiSplitState};
const NO_GAPS: readonly number[] = [];
const BAR_LOOK = "bar";

interface SplitterLines {
    readonly axis: UiDirection;
    readonly gaps: readonly number[];
    readonly dragged: number;
    readonly focused: number;
}

function addGlyphs(list: UiDrawList, glyph: string): void {
    for (let i = 0; i < glyph.length;) {
        const codePoint = glyph.codePointAt(i)!;
        list.addGlyph(codePoint, glyphColumnsOf(codePoint));
        i += codeUnitLength(codePoint);
    }
}

export class UiSplitterDrawer implements UiContentDrawer {
    private readonly _splits: EntityQuery<[typeof UiSplit, typeof UiSplitState]>;
    private readonly _themeWatch = new UiThemeWatch(builtInUiSplitTheme());
    private readonly _changed = {filterLastUpdated: 0, includeDisabled: INCLUDE_DISABLED};
    private readonly _lines = new Map<number, SplitterLines>();
    private readonly _children: Entity[] = [];
    private _theme: Readonly<UiSplitTheme> = builtInUiSplitTheme();

    public constructor(private readonly _source: WorldSource) {
        this._splits = new EntityQuery(_source, [UiSplit, UiSplitState]);
    }

    public changedSince(stamp: number): boolean {
        if (this._themeWatch.differs(this.theme())) return true;
        this._changed.filterLastUpdated = stamp;
        return this._splits.stream({read: DRAWN_SPLIT_COMPONENTS}, this._changed).hasAny();
    }

    public gather(index: UiTreeIndex): void {
        const theme = this._theme = this.theme();
        this._themeWatch.record(theme);
        this._lines.clear();
        const entityManager = this._source.world.entityManager;
        this._splits.stream({read: DRAWN_SPLIT_COMPONENTS}, {includeEntity: true}).consume(({entity, split, state}) => {
            const node = index.indexOf(entity);
            if (node === NOT_IN_TREE) return;
            const spans = childSpansAlong(entityManager, inFlowChildrenOf(entityManager, index, node, this._children), split.axis);
            const gaps = spans.length < 2 ? NO_GAPS : spans.slice(1).map((span, gap) => (spans[gap].end + span.start - theme.thickness) * HALF);
            this._lines.set(node, {axis: split.axis, gaps, dragged: state.dragged, focused: state.focusedGap});
        });
    }

    public hasContent(node: number): boolean {
        const lines = this._lines.get(node);
        return lines !== undefined && lines.gaps.length > 0;
    }

    public emit(list: UiDrawList, node: number, _stateBits: number, content: UiContentBox): void {
        const lines = this._lines.get(node)!;
        const theme = this._theme;
        for (let gap = 0; gap < lines.gaps.length; gap++) {
            const color = gap === lines.dragged || gap === lines.focused ? theme.draggedColor : theme.color;
            if (theme.look === BAR_LOOK) this.emitBar(list, lines.axis, lines.gaps[gap], content, color);
            else if (lines.axis === "row") this.emitColumnLine(list, lines.gaps[gap], content, color);
            else this.emitRowLine(list, lines.gaps[gap], content, color);
        }
    }

    private emitBar(list: UiDrawList, axis: UiDirection, gapStart: number, content: UiContentBox, color: TextColor): void {
        const thickness = this._theme.thickness;
        if (axis === "row") list.fillRect(gapStart, content.top, thickness, content.height, color);
        else list.fillRect(content.left, gapStart, content.width, thickness, color);
    }

    private emitColumnLine(list: UiDrawList, gapStart: number, content: UiContentBox, color: TextColor): void {
        const glyph = this._theme.rowGlyph;
        const x = gapStart + (this._theme.thickness - lineWidthUnits(glyph, COLUMN_METRICS)) * HALF;
        const rows = wholeColumnsIn(content.height);
        for (let row = 0; row < rows; row++) {
            list.beginText(x, content.top + row, color);
            addGlyphs(list, glyph);
        }
    }

    private emitRowLine(list: UiDrawList, gapStart: number, content: UiContentBox, color: TextColor): void {
        const glyph = this._theme.columnGlyph;
        const glyphColumns = lineWidthUnits(glyph, COLUMN_METRICS);
        if (glyphColumns === NO_COLUMNS) return;
        const repeats = Math.floor(wholeColumnsIn(content.width) / glyphColumns);
        list.beginText(content.left, gapStart + (this._theme.thickness - GLYPH_ROWS) * HALF, color);
        for (let i = 0; i < repeats; i++) addGlyphs(list, glyph);
    }

    private theme(): Readonly<UiSplitTheme> {
        return splitThemeOf(this._source.world);
    }
}

import {EntityQuery} from "../../core";
import type {WorldSource} from "../../core/worldSource";
import type {UiContentBox} from "../node/uiContentBox";
import type {UiContentDrawer} from "../node/uiContentDrawers";
import type {UiDrawList} from "../node/uiDrawList";
import {UiRect} from "../node/uiRect";
import {NOT_IN_TREE} from "../node/uiTreeIndex";
import type {UiTreeIndex} from "../node/uiTreeIndex";
import {UiLines} from "./uiLines";
import type {ReadonlyUiLines} from "./uiLines";
import type {UiLinesPainter} from "./uiLinesPainter";

const INCLUDE_DISABLED = true;
const LINES_COMPONENTS = {lines: UiLines};

export type UiLinesPainterFactory = (lines: ReadonlyUiLines) => UiLinesPainter<unknown>;

export class UiLinesDrawer implements UiContentDrawer {
    private readonly _shownLines: EntityQuery<[typeof UiRect, typeof UiLines]>;
    private readonly _lines: (ReadonlyUiLines | undefined)[] = [];
    private readonly _painters = new WeakMap<ReadonlyUiLines, UiLinesPainter<unknown>>();

    public constructor(source: WorldSource, private readonly createPainter: UiLinesPainterFactory) {
        this._shownLines = new EntityQuery(source, [UiRect, UiLines]);
    }

    public changedSince(stamp: number): boolean {
        return this._shownLines.stream({read: LINES_COMPONENTS}, {filterLastUpdated: stamp, includeDisabled: INCLUDE_DISABLED}).hasAny();
    }

    public gather(index: UiTreeIndex): void {
        this._lines.length = index.count;
        this._lines.fill(undefined);
        this._shownLines.stream({read: LINES_COMPONENTS}, {includeEntity: true}).consume(({entity, lines}) => {
            const node = index.indexOf(entity);
            if (node !== NOT_IN_TREE) this._lines[node] = lines;
        });
    }

    public hasContent(node: number): boolean {
        return this._lines[node] !== undefined;
    }

    public emit(list: UiDrawList, node: number, _stateBits: number, content: UiContentBox): void {
        const painter = this.painterOf(this._lines[node]!);
        painter.placeContent(content.width, content.height);
        list.paint(content.left, content.top, content.width, content.height, painter);
    }

    private painterOf(lines: ReadonlyUiLines): UiLinesPainter<unknown> {
        let painter = this._painters.get(lines);
        if (painter === undefined) this._painters.set(lines, painter = this.createPainter(lines));
        return painter;
    }
}

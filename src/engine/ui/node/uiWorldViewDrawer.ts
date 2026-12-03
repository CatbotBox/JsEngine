import {EntityQuery} from "../../core";
import type {WorldSource} from "../../core/worldSource";
import type {UiContentBox} from "./uiContentBox";
import type {UiContentDrawer} from "./uiContentDrawers";
import type {UiDrawList, UiDrawPainter} from "./uiDrawList";
import {UiRect} from "./uiRect";
import {NOT_IN_TREE} from "./uiTreeIndex";
import type {UiTreeIndex} from "./uiTreeIndex";
import {UiWorldView, worldViewPixelScaleOf} from "./uiWorldView";
import type {ReadonlyUiWorldView} from "./uiWorldView";

const INCLUDE_DISABLED = true;
const VIEW_COMPONENTS = {view: UiWorldView};

export type UiWorldViewPainterFactory = (view: ReadonlyUiWorldView, drawer: UiWorldViewDrawer) => UiDrawPainter;

export class UiWorldViewDrawer implements UiContentDrawer {
    private readonly _shownViews: EntityQuery<[typeof UiRect, typeof UiWorldView]>;
    private readonly _allViews: EntityQuery<[typeof UiWorldView]>;
    private readonly _views: (ReadonlyUiWorldView | undefined)[] = [];
    private readonly _painters = new WeakMap<ReadonlyUiWorldView, UiDrawPainter>();
    private readonly _paintedViews = new Set<ReadonlyUiWorldView>();

    public constructor(source: WorldSource, private readonly createPainter: UiWorldViewPainterFactory) {
        this._shownViews = new EntityQuery(source, [UiRect, UiWorldView]);
        this._allViews = new EntityQuery(source, [UiWorldView]);
    }

    public changedSince(stamp: number): boolean {
        return this._shownViews.stream({read: VIEW_COMPONENTS}, {filterLastUpdated: stamp, includeDisabled: INCLUDE_DISABLED}).hasAny();
    }

    public gather(index: UiTreeIndex): void {
        this._views.length = index.count;
        this._views.fill(undefined);
        this._shownViews.stream({read: VIEW_COMPONENTS}, {includeEntity: true}).consume(({entity, view}) => {
            const node = index.indexOf(entity);
            if (node !== NOT_IN_TREE) this._views[node] = view;
        });
    }

    public hasContent(node: number): boolean {
        return this._views[node] !== undefined;
    }

    public emit(list: UiDrawList, node: number, _stateBits: number, content: UiContentBox): void {
        list.paint(content.left, content.top, content.width, content.height, this.painterOf(this._views[node]!));
    }

    public painted(view: ReadonlyUiWorldView, width: number, height: number): void {
        this._paintedViews.add(view);
        const scale = worldViewPixelScaleOf(view);
        view.source?.show(Math.floor(width / scale), Math.floor(height / scale));
    }

    public hideUnpainted(): void {
        const painted = this._paintedViews;
        this._allViews.stream({read: VIEW_COMPONENTS}, {includeDisabled: INCLUDE_DISABLED}).consume(({view}) => {
            if (!painted.has(view)) view.source?.hide();
        });
        painted.clear();
    }

    private painterOf(view: ReadonlyUiWorldView): UiDrawPainter {
        let painter = this._painters.get(view);
        if (painter === undefined) this._painters.set(view, painter = this.createPainter(view, this));
        return painter;
    }
}

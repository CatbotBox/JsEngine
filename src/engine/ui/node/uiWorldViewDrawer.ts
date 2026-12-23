import {EntityQuery} from "../../core";
import type {WorldSource} from "../../core/worldSource";
import type {UiContentBox} from "./uiContentBox";
import type {UiContentDrawer} from "./uiContentDrawers";
import type {UiDrawList, UiDrawPainter} from "./uiDrawList";
import {UiRect} from "./uiRect";
import {NOT_IN_TREE} from "./uiTreeIndex";
import type {UiTreeIndex} from "./uiTreeIndex";
import {UiWorldView, worldViewMagnificationOf} from "./uiWorldView";
import type {ReadonlyUiWorldView} from "./uiWorldView";
import type {UiWorldViewSource} from "./uiWorldViewSource";

const INCLUDE_DISABLED = true;
const VIEW_COMPONENTS = {view: UiWorldView};

export type UiWorldViewPainterFactory = (view: ReadonlyUiWorldView, drawer: UiWorldViewDrawer) => UiDrawPainter;

interface NewFrameWatch {
    readonly source: UiWorldViewSource;
    readonly stop: () => void;
}

export class UiWorldViewDrawer implements UiContentDrawer {
    private readonly _shownViews: EntityQuery<[typeof UiRect, typeof UiWorldView]>;
    private readonly _allViews: EntityQuery<[typeof UiWorldView]>;
    private readonly _views: (ReadonlyUiWorldView | undefined)[] = [];
    private readonly _painters = new WeakMap<ReadonlyUiWorldView, UiDrawPainter>();
    private readonly _paintedViews = new Set<ReadonlyUiWorldView>();
    private readonly _newFrameWatches = new Map<ReadonlyUiWorldView, NewFrameWatch>();

    public constructor(private readonly worldSource: WorldSource, private readonly createPainter: UiWorldViewPainterFactory) {
        this._shownViews = new EntityQuery(worldSource, [UiRect, UiWorldView]);
        this._allViews = new EntityQuery(worldSource, [UiWorldView]);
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
        const magnification = worldViewMagnificationOf(view);
        view.source?.show(Math.floor(width / magnification), Math.floor(height / magnification));
        this.watchNewFrames(view);
    }

    public hideUnpainted(): void {
        const painted = this._paintedViews;
        this._allViews.stream({read: VIEW_COMPONENTS}, {includeDisabled: INCLUDE_DISABLED}).consume(({view}) => {
            if (!painted.has(view)) view.source?.hide();
        });
        for (const [view, watch] of this._newFrameWatches) {
            if (painted.has(view)) continue;
            watch.stop();
            this._newFrameWatches.delete(view);
        }
        painted.clear();
    }

    private watchNewFrames(view: ReadonlyUiWorldView): void {
        const watch = this._newFrameWatches.get(view), source = view.source;
        if (watch?.source === source) return;
        watch?.stop();
        const stop = source?.onNewFrame?.(() => this.worldSource.world.wake());
        if (source === undefined || stop === undefined) this._newFrameWatches.delete(view);
        else this._newFrameWatches.set(view, {source, stop});
    }

    private painterOf(view: ReadonlyUiWorldView): UiDrawPainter {
        let painter = this._painters.get(view);
        if (painter === undefined) this._painters.set(view, painter = this.createPainter(view, this));
        return painter;
    }
}

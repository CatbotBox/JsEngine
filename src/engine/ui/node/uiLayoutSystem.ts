import {System, Unchanged} from "../../core";
import type {EntityQueryStream} from "../../core/entityQueryStream";
import {Camera} from "../../rendering/camera";
import {NO_COVERED_SCREEN_EDGES, sameCoveredEdges} from "../../rendering/coveredScreenEdges";
import type {CoveredScreenEdges} from "../../rendering/coveredScreenEdges";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {coveredScreenEdgesOf} from "../../rendering/screenSafeArea";
import {ScreenSize} from "../../rendering/screenSize";
import {HierarchySyncSystem} from "../../translation/hierarchySyncSystem";
import {FLEX_MEASURE_CHANGE, FLEX_NO_CHANGE, FlexLayout} from "../layout/flexLayout";
import {DEFAULT_UI_SCALE, UiDisplaySettings} from "./uiDisplaySettings";
import {storeLaidOutScroll} from "./uiLaidOutScroll";
import {UiLayoutHooks} from "./uiLayoutHooks";
import type {UiDisplayScaleHook, UiScrollLayoutHook} from "./uiLayoutHooks";
import {UiLayoutInputs} from "./uiLayoutInputs";
import {UiLayoutTree, WATCHED_NODE_COMPONENTS} from "./uiLayoutTree";
import type {UiLayoutRow} from "./uiLayoutTree";
import {
    UI_RECT_CLIP_BOTTOM,
    UI_RECT_CLIP_LEFT,
    UI_RECT_CLIP_RIGHT,
    UI_RECT_CLIP_TOP,
    UI_RECT_FLOATS,
    UI_RECT_HEIGHT,
    UI_RECT_WIDTH,
    UI_RECT_X,
    UI_RECT_Y,
    UiRect,
} from "./uiRect";
import {UiRootSettingsWatch} from "./uiRootSettingsWatch";
import {rootScreenInsets, safeHeightOf, safeWidthOf} from "./uiSafeArea";
import {UiScaleSnapping} from "./uiScaleSnapping";
import {UiSceneRootOrderWatch} from "./uiSceneRootOrderWatch";
import {reachScreenEdges} from "./uiScreenEdges";
import {UiScroll} from "./uiScroll";
import {COLUMN_METRICS} from "../text/textMetrics";
import {NOT_IN_TREE, UiTreeIndex} from "./uiTreeIndex";
import {UiTreeRemap} from "./uiTreeRemap";

const INCLUDE_DISABLED = true;
const INCLUDE_ENTITY = true;
const NEVER_LAID_OUT = -1;
const NO_SNAPPING_VERSION = -1;

type ChangedNodes = EntityQueryStream<{}, {}, typeof WATCHED_NODE_COMPONENTS, true>;

function storeIfChanged(column: Float32Array, offset: number, value: number): boolean {
    const stored = Math.fround(value);
    if (column[offset] === stored) return false;
    column[offset] = stored;
    return true;
}

function storeLaidOutRect(column: Float32Array, base: number, layout: FlexLayout, node: number): boolean {
    let changed = storeIfChanged(column, base + UI_RECT_X, layout.x[node]);
    changed = storeIfChanged(column, base + UI_RECT_Y, layout.y[node]) || changed;
    changed = storeIfChanged(column, base + UI_RECT_WIDTH, layout.width[node]) || changed;
    changed = storeIfChanged(column, base + UI_RECT_HEIGHT, layout.height[node]) || changed;
    changed = storeIfChanged(column, base + UI_RECT_CLIP_LEFT, layout.clipLeft[node]) || changed;
    changed = storeIfChanged(column, base + UI_RECT_CLIP_TOP, layout.clipTop[node]) || changed;
    changed = storeIfChanged(column, base + UI_RECT_CLIP_RIGHT, layout.clipRight[node]) || changed;
    return storeIfChanged(column, base + UI_RECT_CLIP_BOTTOM, layout.clipBottom[node]) || changed;
}

function storeEmptyRect(column: Float32Array, base: number): boolean {
    let changed = false;
    for (let offset = base; offset < base + UI_RECT_FLOATS; offset++) {
        if (storeIfChanged(column, offset, 0)) changed = true;
    }
    return changed;
}

export class UiLayoutSystem extends System {
    private readonly _nodes = this.createEntityQuery([UiRect]);
    private readonly _scrolls = this.createEntityQuery([UiScroll, UiRect]);
    private readonly _cameras = this.createEntityQuery([Camera, ScreenSize]);
    private readonly _rootSettings = new UiRootSettingsWatch(this);
    private readonly _sceneRootOrder = new UiSceneRootOrderWatch();
    private readonly _flexLayout = new FlexLayout();
    private readonly _inputs = new UiLayoutInputs();
    private readonly _remap = new UiTreeRemap();
    private readonly _changedRows: UiLayoutRow[] = [];
    private _tree!: UiLayoutTree;
    private _scrollHook: UiScrollLayoutHook | undefined;
    private _laidOutStamp = 0;
    private _laidOutNodeCount = NEVER_LAID_OUT;
    private _laidOutSnappingVersion = NO_SNAPPING_VERSION;
    private _laidOutDisplayScale = DEFAULT_UI_SCALE;
    private _laidOutScreenWidth = NEVER_LAID_OUT;
    private _laidOutScreenHeight = NEVER_LAID_OUT;
    private _laidOutCovered = NO_COVERED_SCREEN_EDGES;

    override systemGroup() {
        return RenderingSystemGroup;
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._nodes);
        this.world.ensureSystemExists(HierarchySyncSystem);
        this.world.resources.getOrCreate(UiTreeIndex);
        this.world.resources.getOrCreate(UiScaleSnapping);
        this._tree = new UiLayoutTree(this.world);
    }

    onUpdate() {
        const camera = this._cameras.tryGetSingleton({screenSize: ScreenSize});
        const snapping = this.world.resources.getOrCreate(UiScaleSnapping);
        if (camera === undefined) return;
        const screenWidth = camera.screenSize.x, screenHeight = camera.screenSize.y;
        const hooks = this.world.resources.tryGet(UiLayoutHooks);
        const covered = coveredScreenEdgesOf(this.world);
        const displayScale = this.displayScale(hooks?.displayScale, safeWidthOf(covered, screenWidth), safeHeightOf(covered, screenHeight));
        const scrollHook = hooks?.scroll;
        if (scrollHook !== this._scrollHook) this.installScrollHook(scrollHook);
        if (this._flexLayout.installTextMetrics(hooks?.text ?? COLUMN_METRICS)) this._laidOutNodeCount = NEVER_LAID_OUT;
        const changed = this._nodes.stream({optional: WATCHED_NODE_COMPONENTS}, {filterLastUpdated: this._laidOutStamp, includeDisabled: INCLUDE_DISABLED, includeEntity: INCLUDE_ENTITY});
        if (sameCoveredEdges(covered, this._laidOutCovered) && !this.layoutInputsChanged(changed, snapping, displayScale, screenWidth, screenHeight)) return;
        const index = this.world.resources.getOrCreate(UiTreeIndex);
        if (this.needsRebuild(changed, index, snapping, displayScale)) this.rebuild(index, snapping, displayScale);
        else this.restyleChangedRows(index);
        this.layoutRoots(index, covered, screenWidth, screenHeight);
        this.writeRects(index);
        this.writeScrolls(index);
        this._laidOutNodeCount = this._nodes.entityCountIncludingDisabled();
        this._laidOutSnappingVersion = snapping.version;
        this._laidOutDisplayScale = displayScale;
        this._laidOutScreenWidth = screenWidth;
        this._laidOutScreenHeight = screenHeight;
        this._laidOutCovered = covered;
        this._rootSettings.record();
        this._sceneRootOrder.record(this.world);
        this._laidOutStamp = this.world.changeStamps.advance();
    }

    private installScrollHook(hookOrNone: UiScrollLayoutHook | undefined): void {
        this._scrollHook = hookOrNone;
        this._flexLayout.installCaps(hookOrNone?.createCaps());
        this._laidOutNodeCount = NEVER_LAID_OUT;
    }

    private displayScale(hookOrNone: UiDisplayScaleHook | undefined, safeWidth: number, safeHeight: number): number {
        const requested = this.world.resources.tryGet(UiDisplaySettings)?.scale ?? DEFAULT_UI_SCALE;
        return hookOrNone === undefined ? requested : hookOrNone.displayScaleFor(requested, safeWidth, safeHeight);
    }

    private layoutInputsChanged(changed: ChangedNodes, snapping: UiScaleSnapping, displayScale: number, screenWidth: number, screenHeight: number): boolean {
        if (screenWidth !== this._laidOutScreenWidth || screenHeight !== this._laidOutScreenHeight) return true;
        if (snapping.version !== this._laidOutSnappingVersion || displayScale !== this._laidOutDisplayScale) return true;
        if (this._nodes.entityCountIncludingDisabled() !== this._laidOutNodeCount || this._sceneRootOrder.changed(this.world)) return true;
        if (this._tree.ancestorEnabledChanged()) return true;
        const options = {filterLastUpdated: this._laidOutStamp, includeDisabled: INCLUDE_DISABLED};
        return changed.hasAny()
            || this._cameras.stream({read: {screenSize: ScreenSize}}, options).hasAny()
            || this._rootSettings.changedSince(this._laidOutStamp);
    }

    private needsRebuild(changed: ChangedNodes, index: UiTreeIndex, snapping: UiScaleSnapping, displayScale: number): boolean {
        if (this._nodes.entityCountIncludingDisabled() !== this._laidOutNodeCount || this._sceneRootOrder.changed(this.world)) return true;
        if (snapping.version !== this._laidOutSnappingVersion || displayScale !== this._laidOutDisplayScale) return true;
        if (this._tree.ancestorEnabledChanged() || this.nodesMovedSinceLayout()) return true;
        return this.changedRowsReshapeTree(changed) || this._tree.rootsChanged(index, snapping, displayScale);
    }

    private nodesMovedSinceLayout(): boolean {
        for (const archetype of this._nodes.archetypes) {
            if (archetype.lastStructuralChangeStamp >= this._laidOutStamp) return true;
        }
        return false;
    }

    private changedRowsReshapeTree(changed: ChangedNodes): boolean {
        const rows = this._changedRows, tree = this._tree;
        rows.length = 0;
        let reshaped = false;
        changed.forEach(row => {
            if (reshaped) return;
            if (tree.structureChanged(row)) reshaped = true;
            else if (tree.gathered(row)) rows.push(row);
        });
        return reshaped;
    }

    private rebuild(index: UiTreeIndex, snapping: UiScaleSnapping, displayScale: number): void {
        const tree = this._tree, remap = this._remap, layout = this._flexLayout, inputs = this._inputs;
        this._changedRows.length = 0;
        remap.remember(index);
        tree.beginGather();
        this._nodes.stream({optional: WATCHED_NODE_COMPONENTS}, {includeEntity: INCLUDE_ENTITY}).consume(row => {
            if (row.scroll !== undefined) this._scrollHook?.requireScrollAxis(this.entityManager, row.entity, row.scroll);
            tree.gather(row);
        });
        tree.build(index, snapping, displayScale);
        const previousNodeOf = remap.match(index);
        layout.remap(previousNodeOf, index.count);
        inputs.remap(previousNodeOf, index.count);
        const flexTree = tree.flexTreeOf(index);
        for (let node = 0; node < index.count; node++) {
            let change = inputs.changeOf(flexTree, node);
            if (remap.childrenChanged(index, node)) change |= FLEX_MEASURE_CHANGE;
            if (change !== FLEX_NO_CHANGE) layout.markChanged(node, change);
        }
    }

    private restyleChangedRows(index: UiTreeIndex): void {
        const tree = this._tree, layout = this._flexLayout, inputs = this._inputs, rows = this._changedRows;
        const flexTree = tree.flexTreeOf(index);
        for (const row of rows) {
            if (row.scroll !== undefined) this._scrollHook?.requireScrollAxis(this.entityManager, row.entity, row.scroll);
            const node = index.indexOf(row.entity);
            if (node === NOT_IN_TREE) continue;
            tree.restyle(node, row);
            const change = inputs.changeOf(flexTree, node);
            if (change !== FLEX_NO_CHANGE) layout.markChanged(node, change);
        }
        rows.length = 0;
        index.advanceVersion();
    }

    private layoutRoots(index: UiTreeIndex, covered: CoveredScreenEdges, screenWidth: number, screenHeight: number): void {
        const tree = this._tree.flexTreeOf(index);
        const roots = index.roots, scales = index.rootScales;
        for (let i = 0; i < roots.length; i++) {
            const scale = scales[i];
            const insets = rootScreenInsets(index, i, covered, screenWidth, screenHeight);
            reachScreenEdges(index, this._flexLayout, roots[i], this._flexLayout.relayout(tree, roots[i], screenWidth / scale, screenHeight / scale, insets));
        }
    }

    private writeRects(index: UiTreeIndex): void {
        const layout = this._flexLayout;
        this._nodes.stream({write: {rect: UiRect}}).consumeSpans(({start, end, entities, cols}) => {
            const rect = cols.rect!;
            let wrote = false;
            for (let row = start; row < end; row++) {
                const node = index.indexOf(entities[row]);
                const base = row * UI_RECT_FLOATS;
                if (node === NOT_IN_TREE) {
                    if (storeEmptyRect(rect, base)) wrote = true;
                } else if (layout.changedInLastLayout(node) && storeLaidOutRect(rect, base, layout, node)) wrote = true;
            }
            return wrote ? undefined : Unchanged;
        });
    }

    private writeScrolls(index: UiTreeIndex): void {
        const layout = this._flexLayout, inputs = this._inputs;
        this._scrolls.stream({write: {scroll: UiScroll}}, {includeEntity: INCLUDE_ENTITY}).consume(({entity, scroll}) => {
            const node = index.indexOf(entity);
            if (node === NOT_IN_TREE || !layout.changedInLastLayout(node)) return Unchanged;
            const changed = storeLaidOutScroll(scroll, layout, node);
            inputs.storeScrollOffsets(node, scroll.scrollX, scroll.scrollY);
            return changed ? undefined : Unchanged;
        });
    }
}

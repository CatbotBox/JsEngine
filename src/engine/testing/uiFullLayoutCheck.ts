import {System} from "../core";
import type {Entity} from "../core";
import type {SystemCtor} from "../core/system";
import {Camera} from "../rendering/camera";
import {RenderingSystemGroup} from "../rendering/renderingSystemGroup";
import {coveredScreenEdgesOf} from "../rendering/screenSafeArea";
import {ScreenSize} from "../rendering/screenSize";
import {UiSplitLayoutGroup} from "../ui/dock/uiSplitLayoutGroup";
import {FlexLayout} from "../ui/layout/flexLayout";
import {DEFAULT_UI_SCALE, UiDisplaySettings} from "../ui/node/uiDisplaySettings";
import {UiDrawListSystem} from "../ui/node/uiDrawListSystem";
import {UiLayoutHooks} from "../ui/node/uiLayoutHooks";
import {UiLayoutSystem} from "../ui/node/uiLayoutSystem";
import {UiLayoutTree, WATCHED_NODE_COMPONENTS} from "../ui/node/uiLayoutTree";
import {UiRect} from "../ui/node/uiRect";
import {rootScreenInsets, safeHeightOf, safeWidthOf} from "../ui/node/uiSafeArea";
import {UiScaleSnapping} from "../ui/node/uiScaleSnapping";
import {reachScreenEdges} from "../ui/node/uiScreenEdges";
import {UiScroll} from "../ui/node/uiScroll";
import {UiScrollLayoutSystem} from "../ui/node/uiScrollLayoutSystem";
import {NOT_IN_TREE, UiTreeIndex} from "../ui/node/uiTreeIndex";
import {UiPopupPlacementSystem} from "../ui/popup/uiPopupPlacementSystem";
import {UiPopupSidePlacementSystem} from "../ui/popup/uiPopupSidePlacementSystem";
import {COLUMN_METRICS} from "../ui/text/textMetrics";

const INCLUDE_ENTITY = true;
const NO_UNITS = 0;
const NO_NODES = 0;

type RectField = "x" | "y" | "width" | "height" | "clipLeft" | "clipTop" | "clipRight" | "clipBottom";
type ScrollField =
    | "scrollX" | "scrollY" | "contentWidth" | "contentHeight"
    | "verticalTrackX" | "verticalTrackY" | "verticalTrackLength" | "verticalThumbStart" | "verticalThumbLength"
    | "horizontalTrackX" | "horizontalTrackY" | "horizontalTrackLength" | "horizontalThumbStart" | "horizontalThumbLength";

const RECT_FIELDS: readonly RectField[] = ["x", "y", "width", "height", "clipLeft", "clipTop", "clipRight", "clipBottom"];
const SCROLL_FIELDS: readonly ScrollField[] = [
    "scrollX", "scrollY", "contentWidth", "contentHeight",
    "verticalTrackX", "verticalTrackY", "verticalTrackLength", "verticalThumbStart", "verticalThumbLength",
    "horizontalTrackX", "horizontalTrackY", "horizontalTrackLength", "horizontalThumbStart", "horizontalThumbLength",
];

function scrollOutputOf(layout: FlexLayout, field: ScrollField, node: number): number {
    const bars = layout.scrollbars;
    switch (field) {
        case "scrollX": return layout.scrollX[node];
        case "scrollY": return layout.scrollY[node];
        case "contentWidth": return layout.contentWidth[node];
        case "contentHeight": return layout.contentHeight[node];
        case "verticalTrackX": return bars.verticalTrackX[node];
        case "verticalTrackY": return bars.verticalTrackY[node];
        case "verticalTrackLength": return bars.verticalTrackLength[node];
        case "verticalThumbStart": return bars.verticalThumbStart[node];
        case "verticalThumbLength": return bars.verticalThumbLength[node];
        case "horizontalTrackX": return bars.horizontalTrackX[node];
        case "horizontalTrackY": return bars.horizontalTrackY[node];
        case "horizontalTrackLength": return bars.horizontalTrackLength[node];
        case "horizontalThumbStart": return bars.horizontalThumbStart[node];
        case "horizontalThumbLength": return bars.horizontalThumbLength[node];
    }
}

function rectOutputOf(layout: FlexLayout, field: RectField, node: number): number {
    if (node === NOT_IN_TREE) return NO_UNITS;
    switch (field) {
        case "x": return Math.fround(layout.x[node]);
        case "y": return Math.fround(layout.y[node]);
        case "width": return Math.fround(layout.width[node]);
        case "height": return Math.fround(layout.height[node]);
        case "clipLeft": return Math.fround(layout.clipLeft[node]);
        case "clipTop": return Math.fround(layout.clipTop[node]);
        case "clipRight": return Math.fround(layout.clipRight[node]);
        case "clipBottom": return Math.fround(layout.clipBottom[node]);
    }
}

function sameOutput(a: number, b: number): boolean {
    return a === b || (Number.isNaN(a) && Number.isNaN(b));
}

export class UiFullLayoutCheckSystem extends System {
    private readonly _mismatches: string[] = [];
    private _frame = 0;
    private readonly _nodes = this.createEntityQuery([UiRect]);
    private readonly _scrolls = this.createEntityQuery([UiScroll, UiRect]);
    private readonly _cameras = this.createEntityQuery([Camera, ScreenSize]);

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem, UiScrollLayoutSystem, UiSplitLayoutGroup, UiPopupPlacementSystem, UiPopupSidePlacementSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiDrawListSystem];
    }

    public get mismatches(): readonly string[] {
        return this._mismatches;
    }

    onUpdate() {
        const camera = this._cameras.tryGetSingleton({screenSize: ScreenSize});
        this._frame++;
        if (camera === undefined || this._nodes.enabledEntityCount() === NO_NODES) return;
        const screenWidth = camera.screenSize.x, screenHeight = camera.screenSize.y;
        const covered = coveredScreenEdgesOf(this.world);
        const hooks = this.world.resources.tryGet(UiLayoutHooks);
        const requested = this.world.resources.tryGet(UiDisplaySettings)?.scale ?? DEFAULT_UI_SCALE;
        const displayScale = hooks?.displayScale === undefined ? requested : hooks.displayScale.displayScaleFor(requested, safeWidthOf(covered, screenWidth), safeHeightOf(covered, screenHeight));
        const snapping = this.world.resources.getOrCreate(UiScaleSnapping);
        const tree = new UiLayoutTree(this.world), index = new UiTreeIndex(), layout = new FlexLayout();
        tree.beginGather();
        this._nodes.stream({optional: WATCHED_NODE_COMPONENTS}, {includeEntity: INCLUDE_ENTITY}).consume(row => tree.gather(row));
        tree.build(index, snapping, displayScale);
        layout.installCaps(hooks?.scroll?.createCaps());
        layout.installTextMetrics(hooks?.text ?? COLUMN_METRICS);
        const flexTree = tree.flexTreeOf(index);
        for (let i = 0; i < index.roots.length; i++) {
            const scale = index.rootScales[i];
            const insets = rootScreenInsets(index, i, covered, screenWidth, screenHeight);
            reachScreenEdges(index, layout, index.roots[i], layout.layout(flexTree, index.roots[i], screenWidth / scale, screenHeight / scale, insets));
        }
        const mismatches: string[] = [];
        this.compareIndex(index, mismatches);
        this.compareRects(index, layout, mismatches);
        this.compareScrolls(index, layout, mismatches);
        for (const mismatch of mismatches) this._mismatches.push(`frame ${this._frame}: ${mismatch}`);
    }

    private nameOf(entity: Entity): string {
        return this.entityManager.nameOf(entity) ?? `entity ${entity}`;
    }

    private compareIndex(full: UiTreeIndex, mismatches: string[]): void {
        const kept = this.world.resources.get(UiTreeIndex);
        const lists: readonly (readonly [string, ArrayLike<unknown>, ArrayLike<unknown>, number])[] = [
            ["entities", kept.entities, full.entities, full.count],
            ["parents", kept.parentIndex, full.parentIndex, full.count],
            ["depths", kept.depth, full.depth, full.count],
            ["subtree ends", kept.subtreeEnd, full.subtreeEnd, full.count],
            ["scales", kept.scales, full.scales, full.count],
            ["roots", kept.roots, full.roots, full.roots.length],
            ["root scales", kept.rootScales, full.rootScales, full.roots.length],
            ["roots blocking game input", kept.rootBlocksGameInput, full.rootBlocksGameInput, full.roots.length],
            ["roots covering the whole screen", kept.rootCoversWholeScreen, full.rootCoversWholeScreen, full.roots.length],
            ["reached screen edges", kept.reachedScreenEdges, full.reachedScreenEdges, full.count],
        ];
        if (kept.count !== full.count) mismatches.push(`the tree index holds ${kept.count} nodes instead of ${full.count}`);
        if (kept.roots.length !== full.roots.length) mismatches.push(`the tree index holds ${kept.roots.length} roots instead of ${full.roots.length}`);
        for (const [label, actual, expected, count] of lists) {
            for (let i = 0; i < count; i++) {
                if (actual[i] !== expected[i]) mismatches.push(`tree index ${label}[${i}]: ${String(actual[i])} instead of ${String(expected[i])}`);
            }
        }
    }

    private compareRects(full: UiTreeIndex, layout: FlexLayout, mismatches: string[]): void {
        this._nodes.stream({read: {rect: UiRect}}, {includeEntity: INCLUDE_ENTITY}).consume(({entity, rect}) => {
            const node = full.indexOf(entity);
            for (const field of RECT_FIELDS) {
                const expected = rectOutputOf(layout, field, node);
                if (!sameOutput(rect[field], expected)) mismatches.push(`${this.nameOf(entity)} rect ${field}: ${rect[field]} instead of ${expected}`);
            }
        });
    }

    private compareScrolls(full: UiTreeIndex, layout: FlexLayout, mismatches: string[]): void {
        this._scrolls.stream({read: {scroll: UiScroll}}, {includeEntity: INCLUDE_ENTITY}).consume(({entity, scroll}) => {
            const node = full.indexOf(entity);
            if (node === NOT_IN_TREE) return;
            for (const field of SCROLL_FIELDS) {
                const expected = scrollOutputOf(layout, field, node);
                if (!sameOutput(scroll[field], expected)) mismatches.push(`${this.nameOf(entity)} scroll ${field}: ${scroll[field]} instead of ${expected}`);
            }
        });
    }
}

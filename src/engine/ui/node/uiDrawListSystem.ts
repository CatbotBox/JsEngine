import {System} from "../../core";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {TextColor} from "../../rendering/textColor";
import {AXIS_X, AXIS_Y} from "../layout/flexAxis";
import type {FlexContainerStyle} from "../layout/flexStyle";
import {UiBox, uiBoxBackground, uiBoxBorderColor} from "./uiBox";
import {UiContentBox} from "./uiContentBox";
import {UiContentDrawers} from "./uiContentDrawers";
import type {UiContentDrawer} from "./uiContentDrawers";
import {UiDrawList} from "./uiDrawList";
import {UiImage} from "./uiImage";
import {UiLayout} from "./uiLayout";
import {uiTextMetricsOf} from "./uiLayoutHooks";
import {UiLayoutSystem} from "./uiLayoutSystem";
import {UI_RECT_CLIP_BOTTOM, UI_RECT_CLIP_LEFT, UI_RECT_CLIP_RIGHT, UI_RECT_CLIP_TOP, UI_RECT_FLOATS, UI_RECT_HEIGHT, UI_RECT_WIDTH, UI_RECT_X, UI_RECT_Y, UiRect} from "./uiRect";
import {filledExtentOn, filledScreenEdges, filledStartOn} from "./uiScreenEdges";
import {UiScroll} from "./uiScroll";
import {emitScrollbars} from "./uiScrollbarDraw";
import {NO_UI_STATE, UiState} from "./uiState";
import {UiText} from "./uiText";
import {emitText} from "./uiTextDraw";
import {NOT_IN_TREE, UiTreeIndex} from "./uiTreeIndex";
import type {SystemCtor} from "../../core/system";

const NEVER_BUILT = -1;
const NO_DRAWERS_VERSION = 0;
const NO_DRAWERS: readonly UiContentDrawer[] = [];
const INCLUDE_DISABLED = true;
const INITIAL_CAPACITY_NODES = 16;
const CAPACITY_GROWTH_FACTOR = 2;

const DRAWN_NODE_COMPONENTS = {
    box: UiBox,
    text: UiText,
    image: UiImage,
    layout: UiLayout,
    state: UiState,
    scroll: UiScroll,
};

const STYLE_COMPONENTS = {
    box: UiBox,
    text: UiText,
    image: UiImage,
    state: UiState,
    scroll: UiScroll,
};

function resetColumn<T>(column: (T | undefined)[], count: number): void {
    column.length = count;
    column.fill(undefined);
}

function emitImage(list: UiDrawList, image: Readonly<UiImage>, content: UiContentBox): void {
    if (image.image === undefined) return;
    if (image.fit === "stretch") list.image(content.left, content.top, image.image, image.tint, image.opacity, content.width, content.height);
    else list.image(content.left, content.top, image.image, image.tint, image.opacity);
}

export class UiDrawListSystem extends System {
    private readonly _nodes = this.createEntityQuery([UiRect]);
    private readonly _content = new UiContentBox();
    private _builtTreeVersion = NEVER_BUILT;
    private _builtStamp = 0;
    private _builtDrawersVersion = NO_DRAWERS_VERSION;
    private _drawers = NO_DRAWERS;
    private _rects = new Float64Array(INITIAL_CAPACITY_NODES * UI_RECT_FLOATS);
    private readonly _boxes: (Readonly<UiBox> | undefined)[] = [];
    private readonly _texts: (Readonly<UiText> | undefined)[] = [];
    private readonly _images: (Readonly<UiImage> | undefined)[] = [];
    private readonly _layouts: (FlexContainerStyle | undefined)[] = [];
    private readonly _scrolls: (Readonly<UiScroll> | undefined)[] = [];
    private readonly _stateBits: number[] = [];

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._nodes);
        this.world.ensureSystemExists(UiLayoutSystem);
        this.world.resources.getOrCreate(UiDrawList);
    }

    onUpdate() {
        const resources = this.world.resources;
        const index = resources.tryGet(UiTreeIndex);
        if (index === undefined) return;
        const drawers = resources.tryGet(UiContentDrawers);
        const drawersVersion = drawers?.version ?? NO_DRAWERS_VERSION;
        this._drawers = drawers?.drawers ?? NO_DRAWERS;
        if (index.version === this._builtTreeVersion && drawersVersion === this._builtDrawersVersion && !this.stylesChanged()) return;
        const list = resources.getOrCreate(UiDrawList);
        this.gatherNodes(index);
        this.build(index, list);
        this._builtTreeVersion = index.version;
        this._builtDrawersVersion = drawersVersion;
        this._builtStamp = this.world.changeStamps.advance();
    }

    private stylesChanged(): boolean {
        const stamp = this._builtStamp;
        if (this._nodes.stream({optional: STYLE_COMPONENTS}, {filterLastUpdated: stamp, includeDisabled: INCLUDE_DISABLED}).hasAny()) return true;
        return this._drawers.some(drawer => drawer.changedSince(stamp));
    }

    private gatherNodes(index: UiTreeIndex): void {
        const count = index.count;
        this.ensureCapacity(count);
        resetColumn(this._boxes, count);
        resetColumn(this._texts, count);
        resetColumn(this._images, count);
        resetColumn(this._layouts, count);
        resetColumn(this._scrolls, count);
        this._stateBits.length = count;
        this._stateBits.fill(NO_UI_STATE);
        const rects = this._rects;
        this._nodes.stream({read: {rect: UiRect}, optional: DRAWN_NODE_COMPONENTS}, {includeEntity: true}).consume(({entity, rect, box, text, image, layout, state, scroll}) => {
            const node = index.indexOf(entity);
            if (node === NOT_IN_TREE) return;
            const base = node * UI_RECT_FLOATS;
            rects[base + UI_RECT_X] = rect.x;
            rects[base + UI_RECT_Y] = rect.y;
            rects[base + UI_RECT_WIDTH] = rect.width;
            rects[base + UI_RECT_HEIGHT] = rect.height;
            rects[base + UI_RECT_CLIP_LEFT] = rect.clipLeft;
            rects[base + UI_RECT_CLIP_TOP] = rect.clipTop;
            rects[base + UI_RECT_CLIP_RIGHT] = rect.clipRight;
            rects[base + UI_RECT_CLIP_BOTTOM] = rect.clipBottom;
            this._boxes[node] = box;
            this._texts[node] = text;
            this._images[node] = image;
            this._layouts[node] = layout;
            this._scrolls[node] = scroll;
            this._stateBits[node] = state?.bits ?? NO_UI_STATE;
        });
        const drawers = this._drawers;
        for (let i = 0; i < drawers.length; i++) drawers[i].gather(index);
    }

    private build(index: UiTreeIndex, list: UiDrawList): void {
        list.clear();
        list.textMetrics = uiTextMetricsOf(this.world);
        const roots = index.roots, rootScales = index.rootScales, scales = index.scales, subtreeEnd = index.subtreeEnd, reachedEdges = index.reachedScreenEdges;
        for (let i = 0; i < roots.length; i++) {
            list.beginRoot(rootScales[i]);
            const root = roots[i];
            for (let node = root; node < subtreeEnd[root]; node++) {
                list.useScale(scales[node]);
                this.emitNode(list, node, reachedEdges[node]);
            }
        }
        list.finish();
    }

    private emitNode(list: UiDrawList, node: number, reachedEdges: number): void {
        const rects = this._rects, base = node * UI_RECT_FLOATS;
        const x = rects[base + UI_RECT_X], y = rects[base + UI_RECT_Y];
        const width = rects[base + UI_RECT_WIDTH], height = rects[base + UI_RECT_HEIGHT];
        const clipLeft = rects[base + UI_RECT_CLIP_LEFT], clipTop = rects[base + UI_RECT_CLIP_TOP];
        const clipRight = rects[base + UI_RECT_CLIP_RIGHT], clipBottom = rects[base + UI_RECT_CLIP_BOTTOM];
        list.clipTo(clipLeft, clipTop, clipRight, clipBottom);
        const box = this._boxes[node], stateBits = this._stateBits[node];
        if (box !== undefined) {
            const background = uiBoxBackground(box, stateBits);
            if (!TextColor.isDefault(background)) {
                const filledEdges = filledScreenEdges(reachedEdges, box);
                const filledWidth = filledExtentOn(AXIS_X, filledEdges, x, width, clipLeft, clipRight), filledHeight = filledExtentOn(AXIS_Y, filledEdges, y, height, clipTop, clipBottom);
                list.fillRect(filledStartOn(AXIS_X, filledEdges, x, clipLeft), filledStartOn(AXIS_Y, filledEdges, y, clipTop), filledWidth, filledHeight, background, box.cornerRadius);
            }
            if (box.border !== "none") list.border(x, y, width, height, box.border, uiBoxBorderColor(box, stateBits), box.cornerRadius);
        }
        const scroll = this._scrolls[node];
        if (scroll !== undefined) emitScrollbars(list, scroll);
        const text = this._texts[node], image = this._images[node];
        if (text === undefined && image === undefined && !this.hasDrawnContent(node)) return;
        const content = this._content.measure(x, y, width, height, this._layouts[node], box);
        list.clipTo(Math.max(clipLeft, content.left), Math.max(clipTop, content.top), Math.min(clipRight, content.left + content.width), Math.min(clipBottom, content.top + content.height));
        if (image !== undefined) emitImage(list, image, content);
        const drawers = this._drawers;
        for (let i = 0; i < drawers.length; i++) {
            if (drawers[i].hasContent(node)) drawers[i].emit(list, node, stateBits, content);
        }
        if (text !== undefined) emitText(list, text, content);
    }

    private hasDrawnContent(node: number): boolean {
        const drawers = this._drawers;
        for (let i = 0; i < drawers.length; i++) {
            if (drawers[i].hasContent(node)) return true;
        }
        return false;
    }

    private ensureCapacity(count: number): void {
        const required = count * UI_RECT_FLOATS;
        if (required <= this._rects.length) return;
        let capacity = this._rects.length;
        while (capacity < required) capacity *= CAPACITY_GROWTH_FACTOR;
        this._rects = new Float64Array(capacity);
    }
}

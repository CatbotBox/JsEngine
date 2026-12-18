import {System, Unchanged} from "../../core";
import type {Entity} from "../../core";
import {Camera} from "../../rendering/camera";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {ScreenSize} from "../../rendering/screenSize";
import {Children} from "../../translation/children";
import {HierarchySyncSystem} from "../../translation/hierarchySyncSystem";
import {Parent} from "../../translation/parent";
import {FlexLayout} from "../layout/flexLayout";
import type {FlexLayoutTree} from "../layout/flexLayout";
import type {FlexBoxStyle, FlexContainerStyle, FlexFieldContent, FlexImageContent, FlexOffsetStyle, FlexScrollStyle, FlexSizeStyle, FlexTextContent} from "../layout/flexStyle";
import {UiBox} from "./uiBox";
import {DEFAULT_UI_SCALE, UiDisplaySettings} from "./uiDisplaySettings";
import {UiImage} from "./uiImage";
import {storeLaidOutScroll} from "./uiLaidOutScroll";
import {UiLayout} from "./uiLayout";
import {UiLayoutHooks} from "./uiLayoutHooks";
import type {UiDisplayScaleHook, UiScrollLayoutHook} from "./uiLayoutHooks";
import {UiOffset} from "./uiOffset";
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
import {isUiRoot, UiRootOrder} from "./uiRootOrder";
import {UiRootSettingsWatch} from "./uiRootSettingsWatch";
import {UiScale} from "./uiScale";
import {UiScaleSnapping} from "./uiScaleSnapping";
import {UiSceneRootOrderWatch} from "./uiSceneRootOrderWatch";
import {UiScroll} from "./uiScroll";
import {UiSize} from "./uiSize";
import {UiText} from "./uiText";
import {UiTextField} from "../textField/uiTextField";
import {COLUMN_METRICS} from "../text/textMetrics";
import {NOT_IN_TREE, UiTreeIndex} from "./uiTreeIndex";

const INCLUDE_DISABLED = true;
const NEVER_LAID_OUT = -1;
const NO_SNAPPING_VERSION = -1;
const UNSCALED = 1;

const WATCHED_NODE_COMPONENTS = {
    layout: UiLayout,
    size: UiSize,
    offset: UiOffset,
    text: UiText,
    textField: UiTextField,
    image: UiImage,
    scroll: UiScroll,
    box: UiBox,
    scale: UiScale,
    children: Children,
    parent: Parent,
};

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

function isSubtreeScale(scale: number): boolean {
    return scale > 0 && Number.isFinite(scale);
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
    private _scrollHook: UiScrollLayoutHook | undefined;
    private _laidOutStamp = 0;
    private _laidOutNodeCount = NEVER_LAID_OUT;
    private _laidOutSnappingVersion = NO_SNAPPING_VERSION;
    private _laidOutDisplayScale = DEFAULT_UI_SCALE;
    private _laidOutScreenWidth = NEVER_LAID_OUT;
    private _laidOutScreenHeight = NEVER_LAID_OUT;

    private readonly _slotOfEntity = new Map<Entity, number>();
    private readonly _slotEntities: Entity[] = [];
    private readonly _slotChildren: (readonly Entity[] | undefined)[] = [];
    private readonly _slotIsRoot: boolean[] = [];
    private readonly _slotContainers: (FlexContainerStyle | undefined)[] = [];
    private readonly _slotSizes: (FlexSizeStyle | undefined)[] = [];
    private readonly _slotOffsets: (FlexOffsetStyle | undefined)[] = [];
    private readonly _slotTexts: (FlexTextContent | undefined)[] = [];
    private readonly _slotFields: (FlexFieldContent | undefined)[] = [];
    private readonly _slotImages: (FlexImageContent | undefined)[] = [];
    private readonly _slotScrolls: (FlexScrollStyle | undefined)[] = [];
    private readonly _slotBoxes: (FlexBoxStyle | undefined)[] = [];
    private readonly _slotScales: (number | undefined)[] = [];
    private readonly _rootOrder = new UiRootOrder();

    private readonly _containers: (FlexContainerStyle | undefined)[] = [];
    private readonly _sizes: (FlexSizeStyle | undefined)[] = [];
    private readonly _offsets: (FlexOffsetStyle | undefined)[] = [];
    private readonly _texts: (FlexTextContent | undefined)[] = [];
    private readonly _fields: (FlexFieldContent | undefined)[] = [];
    private readonly _images: (FlexImageContent | undefined)[] = [];
    private readonly _scrollStyles: (FlexScrollStyle | undefined)[] = [];
    private readonly _boxes: (FlexBoxStyle | undefined)[] = [];
    private readonly _relativeScales: number[] = [];
    private readonly _stackSlots: number[] = [];
    private readonly _stackParents: number[] = [];

    override systemGroup() {
        return RenderingSystemGroup;
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._nodes);
        this.world.ensureSystemExists(HierarchySyncSystem);
        this.world.resources.getOrCreate(UiTreeIndex);
        this.world.resources.getOrCreate(UiScaleSnapping);
    }

    onUpdate() {
        const camera = this._cameras.tryGetSingleton({screenSize: ScreenSize});
        const snapping = this.world.resources.getOrCreate(UiScaleSnapping);
        if (camera === undefined) return;
        const screenWidth = camera.screenSize.x, screenHeight = camera.screenSize.y;
        const hooks = this.world.resources.tryGet(UiLayoutHooks);
        const displayScale = this.displayScale(hooks?.displayScale, screenWidth, screenHeight);
        const scrollHook = hooks?.scroll;
        if (scrollHook !== this._scrollHook) this.installScrollHook(scrollHook);
        if (this._flexLayout.installTextMetrics(hooks?.text ?? COLUMN_METRICS)) this._laidOutNodeCount = NEVER_LAID_OUT;
        if (!this.layoutInputsChanged(snapping, displayScale, screenWidth, screenHeight)) return;
        const index = this.world.resources.getOrCreate(UiTreeIndex);
        this.gatherNodes();
        this.buildTree(index, snapping, displayScale);
        this.layoutRoots(index, screenWidth, screenHeight);
        this.writeRects(index);
        this.writeScrolls(index);
        this._laidOutNodeCount = this._nodes.entityCountIncludingDisabled();
        this._laidOutSnappingVersion = snapping.version;
        this._laidOutDisplayScale = displayScale;
        this._laidOutScreenWidth = screenWidth;
        this._laidOutScreenHeight = screenHeight;
        this._rootSettings.record();
        this._sceneRootOrder.record(this.world);
        this._laidOutStamp = this.world.changeStamps.advance();
    }

    private installScrollHook(hookOrNone: UiScrollLayoutHook | undefined): void {
        this._scrollHook = hookOrNone;
        this._flexLayout.installCaps(hookOrNone?.createCaps());
        this._laidOutNodeCount = NEVER_LAID_OUT;
    }

    private displayScale(hookOrNone: UiDisplayScaleHook | undefined, screenWidth: number, screenHeight: number): number {
        const requested = this.world.resources.tryGet(UiDisplaySettings)?.scale ?? DEFAULT_UI_SCALE;
        return hookOrNone === undefined ? requested : hookOrNone.displayScaleFor(requested, screenWidth, screenHeight);
    }

    private layoutInputsChanged(snapping: UiScaleSnapping, displayScale: number, screenWidth: number, screenHeight: number): boolean {
        if (screenWidth !== this._laidOutScreenWidth || screenHeight !== this._laidOutScreenHeight) return true;
        if (snapping.version !== this._laidOutSnappingVersion || displayScale !== this._laidOutDisplayScale) return true;
        if (this._nodes.entityCountIncludingDisabled() !== this._laidOutNodeCount || this._sceneRootOrder.changed(this.world)) return true;
        if (this._rootOrder.ancestorEnabledChanged(this.world)) return true;
        const options = {filterLastUpdated: this._laidOutStamp, includeDisabled: INCLUDE_DISABLED};
        return this._nodes.stream({optional: WATCHED_NODE_COMPONENTS}, options).hasAny()
            || this._cameras.stream({read: {screenSize: ScreenSize}}, options).hasAny()
            || this._rootSettings.changedSince(this._laidOutStamp);
    }

    private gatherNodes(): void {
        this._slotOfEntity.clear();
        this._slotEntities.length = 0;
        this._slotChildren.length = 0;
        this._slotIsRoot.length = 0;
        this._slotContainers.length = 0;
        this._slotSizes.length = 0;
        this._slotOffsets.length = 0;
        this._slotTexts.length = 0;
        this._slotFields.length = 0;
        this._slotImages.length = 0;
        this._slotScrolls.length = 0;
        this._slotBoxes.length = 0;
        this._slotScales.length = 0;
        this._nodes.stream({optional: WATCHED_NODE_COMPONENTS}, {includeEntity: true}).consume(row => {
            if (row.scroll !== undefined) this._scrollHook?.requireScrollAxis(this.entityManager, row.entity, row.scroll);
            this._slotOfEntity.set(row.entity, this._slotEntities.length);
            this._slotEntities.push(row.entity);
            this._slotChildren.push(row.children?.children);
            this._slotIsRoot.push(isUiRoot(this.world, row.entity));
            this._slotContainers.push(row.layout);
            this._slotSizes.push(row.size);
            this._slotOffsets.push(row.offset);
            this._slotTexts.push(row.text);
            this._slotFields.push(row.textField);
            this._slotImages.push(row.image);
            this._slotScrolls.push(row.scroll);
            this._slotBoxes.push(row.box);
            this._slotScales.push(row.scale?.scale);
        });
    }

    private buildTree(index: UiTreeIndex, snapping: UiScaleSnapping, displayScale: number): void {
        index.clear();
        this._containers.length = 0;
        this._sizes.length = 0;
        this._offsets.length = 0;
        this._texts.length = 0;
        this._fields.length = 0;
        this._images.length = 0;
        this._scrollStyles.length = 0;
        this._boxes.length = 0;
        this._relativeScales.length = 0;
        const order = this._rootOrder;
        order.clear();
        for (let slot = 0; slot < this._slotEntities.length; slot++) {
            if (this._slotIsRoot[slot]) order.add(slot, this._slotEntities[slot]);
        }
        order.sort(this.world);
        for (const root of order.roots) {
            const scale = snapping.effectiveScale(root.settings.requestedScale(displayScale));
            const rootIndex = index.beginRoot(root.entity, scale, root.settings.blocksGameInput);
            this.copyStyles(root.slot, rootIndex);
            this.pushChildren(root.slot, rootIndex);
            this.appendStackedNodes(index, snapping);
            index.closeSubtrees(rootIndex);
        }
    }

    private pushChildren(slot: number, treeIndex: number): void {
        const children = this._slotChildren[slot];
        if (children === undefined) return;
        for (let i = children.length - 1; i >= 0; i--) {
            const childSlot = this._slotOfEntity.get(children[i]);
            if (childSlot === undefined || this._slotIsRoot[childSlot]) continue;
            this._stackSlots.push(childSlot);
            this._stackParents.push(treeIndex);
        }
    }

    private appendStackedNodes(index: UiTreeIndex, snapping: UiScaleSnapping): void {
        const slots = this._stackSlots, parents = this._stackParents;
        while (slots.length > 0) {
            const slot = slots.pop()!;
            const parent = parents.pop()!;
            const entity = this._slotEntities[slot];
            if (index.indexOf(entity) !== NOT_IN_TREE) continue;
            const treeIndex = index.append(entity, parent);
            this.copyStyles(slot, treeIndex);
            this.scaleSubtree(index, snapping, slot, treeIndex, parent);
            this.pushChildren(slot, treeIndex);
        }
    }

    private scaleSubtree(index: UiTreeIndex, snapping: UiScaleSnapping, slot: number, treeIndex: number, parent: number): void {
        const requested = this._slotScales[slot], parentScale = index.scaleOf(parent);
        if (requested === undefined || !isSubtreeScale(requested) || !isSubtreeScale(parentScale)) return;
        const scale = snapping.effectiveScale(parentScale * requested);
        index.scaleSubtree(treeIndex, scale);
        this._relativeScales[treeIndex] = scale / parentScale;
    }

    private copyStyles(slot: number, treeIndex: number): void {
        this._containers[treeIndex] = this._slotContainers[slot];
        this._sizes[treeIndex] = this._slotSizes[slot];
        this._offsets[treeIndex] = this._slotOffsets[slot];
        this._texts[treeIndex] = this._slotTexts[slot];
        this._fields[treeIndex] = this._slotFields[slot];
        this._images[treeIndex] = this._slotImages[slot];
        this._scrollStyles[treeIndex] = this._slotScrolls[slot];
        this._boxes[treeIndex] = this._slotBoxes[slot];
        this._relativeScales[treeIndex] = UNSCALED;
    }

    private layoutRoots(index: UiTreeIndex, screenWidth: number, screenHeight: number): void {
        const tree: FlexLayoutTree = {
            count: index.count,
            subtreeEnd: index.subtreeEnd,
            containers: this._containers,
            sizes: this._sizes,
            offsets: this._offsets,
            texts: this._texts,
            fields: this._fields,
            images: this._images,
            scrolls: this._scrollStyles,
            boxes: this._boxes,
            relativeScales: this._relativeScales,
        };
        const roots = index.roots, scales = index.rootScales;
        for (let i = 0; i < roots.length; i++) {
            const scale = scales[i];
            this._flexLayout.layout(tree, roots[i], screenWidth / scale, screenHeight / scale);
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
                const changed = node === NOT_IN_TREE ? storeEmptyRect(rect, base) : storeLaidOutRect(rect, base, layout, node);
                if (changed) wrote = true;
            }
            return wrote ? undefined : Unchanged;
        });
    }

    private writeScrolls(index: UiTreeIndex): void {
        const layout = this._flexLayout;
        this._scrolls.stream({write: {scroll: UiScroll}}, {includeEntity: true}).consume(({entity, scroll}) => {
            const node = index.indexOf(entity);
            if (node === NOT_IN_TREE) return Unchanged;
            return storeLaidOutScroll(scroll, layout, node) ? undefined : Unchanged;
        });
    }
}

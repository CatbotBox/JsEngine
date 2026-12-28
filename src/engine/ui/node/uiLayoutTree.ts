import type {Entity, World} from "../../core";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import type {RWRow} from "../../util/tokenUtils";
import type {FlexLayoutTree} from "../layout/flexLayout";
import type {FlexBoxStyle, FlexContainerStyle, FlexFieldContent, FlexImageContent, FlexOffsetStyle, FlexScrollStyle, FlexSizeStyle, FlexTextContent} from "../layout/flexStyle";
import {UiTextField} from "../textField/uiTextField";
import {UiBox} from "./uiBox";
import {UiImage} from "./uiImage";
import {UiLayout} from "./uiLayout";
import {UiOffset} from "./uiOffset";
import {isUiRoot, UiRootOrder} from "./uiRootOrder";
import type {UiRootEntry} from "./uiRootOrder";
import {UiScale} from "./uiScale";
import type {UiScaleSnapping} from "./uiScaleSnapping";
import {UiScroll} from "./uiScroll";
import {UiSize} from "./uiSize";
import {UiText} from "./uiText";
import {NOT_IN_TREE} from "./uiTreeIndex";
import type {UiTreeIndex} from "./uiTreeIndex";

export const WATCHED_NODE_COMPONENTS = {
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

export type UiLayoutRow = RWRow<{}, {}, typeof WATCHED_NODE_COMPONENTS, true>;

const UNSCALED = 1;
const NO_CHILDREN: readonly Entity[] = [];

function isSubtreeScale(scale: number): boolean {
    return scale > 0 && Number.isFinite(scale);
}

function childrenOf(row: UiLayoutRow): readonly Entity[] {
    return row.children === undefined ? NO_CHILDREN : row.children.children;
}

function sameEntities(a: readonly Entity[], b: readonly Entity[]): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) return false;
    }
    return true;
}

export class UiLayoutTree {
    public readonly containers: (FlexContainerStyle | undefined)[] = [];
    public readonly sizes: (FlexSizeStyle | undefined)[] = [];
    public readonly offsets: (FlexOffsetStyle | undefined)[] = [];
    public readonly texts: (FlexTextContent | undefined)[] = [];
    public readonly fields: (FlexFieldContent | undefined)[] = [];
    public readonly images: (FlexImageContent | undefined)[] = [];
    public readonly scrolls: (FlexScrollStyle | undefined)[] = [];
    public readonly boxes: (FlexBoxStyle | undefined)[] = [];
    public readonly relativeScales: number[] = [];

    private readonly _slotOfEntity = new Map<Entity, number>();
    private readonly _slotEntities: Entity[] = [];
    private readonly _slotChildren: (readonly Entity[])[] = [];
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
    private readonly _stackSlots: number[] = [];
    private readonly _stackParents: number[] = [];

    public constructor(private readonly _world: World) {
    }

    public ancestorEnabledChanged(): boolean {
        return this._rootOrder.ancestorEnabledChanged(this._world);
    }

    public flexTreeOf(index: UiTreeIndex): FlexLayoutTree {
        return {
            count: index.count,
            subtreeEnd: index.subtreeEnd,
            containers: this.containers,
            sizes: this.sizes,
            offsets: this.offsets,
            texts: this.texts,
            fields: this.fields,
            images: this.images,
            scrolls: this.scrolls,
            boxes: this.boxes,
            relativeScales: this.relativeScales,
        };
    }

    public beginGather(): void {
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
    }

    public gather(row: UiLayoutRow): void {
        this._slotOfEntity.set(row.entity, this._slotEntities.length);
        this._slotEntities.push(row.entity);
        this._slotChildren.push([...childrenOf(row)]);
        this._slotIsRoot.push(isUiRoot(this._world, row.entity));
        this._slotContainers.push(row.layout);
        this._slotSizes.push(row.size);
        this._slotOffsets.push(row.offset);
        this._slotTexts.push(row.text);
        this._slotFields.push(row.textField);
        this._slotImages.push(row.image);
        this._slotScrolls.push(row.scroll);
        this._slotBoxes.push(row.box);
        this._slotScales.push(row.scale?.scale);
    }

    public gathered(row: UiLayoutRow): boolean {
        return this._slotOfEntity.has(row.entity);
    }

    public structureChanged(row: UiLayoutRow): boolean {
        const slot = this._slotOfEntity.get(row.entity);
        if (slot === undefined) return this._world.entityManager.isEnabled(row.entity);
        return !sameEntities(this._slotChildren[slot], childrenOf(row))
            || this._slotIsRoot[slot] !== isUiRoot(this._world, row.entity)
            || this._slotScales[slot] !== row.scale?.scale;
    }

    public restyle(node: number, row: UiLayoutRow): void {
        this.containers[node] = row.layout;
        this.sizes[node] = row.size;
        this.offsets[node] = row.offset;
        this.texts[node] = row.text;
        this.fields[node] = row.textField;
        this.images[node] = row.image;
        this.scrolls[node] = row.scroll;
        this.boxes[node] = row.box;
    }

    public rootsChanged(index: UiTreeIndex, snapping: UiScaleSnapping, displayScale: number): boolean {
        const roots = this.sortedRoots();
        if (roots.length !== index.roots.length) return true;
        for (let i = 0; i < roots.length; i++) {
            const root = roots[i];
            if (index.entities[index.roots[i]] !== root.entity) return true;
            if (snapping.effectiveScale(root.settings.requestedScale(displayScale)) !== index.rootScales[i]) return true;
            if (root.settings.blocksGameInput !== index.rootBlocksGameInput[i]) return true;
            if (root.settings.coversWholeScreen !== index.rootCoversWholeScreen[i]) return true;
        }
        return false;
    }

    public build(index: UiTreeIndex, snapping: UiScaleSnapping, displayScale: number): void {
        index.clear();
        this.containers.length = 0;
        this.sizes.length = 0;
        this.offsets.length = 0;
        this.texts.length = 0;
        this.fields.length = 0;
        this.images.length = 0;
        this.scrolls.length = 0;
        this.boxes.length = 0;
        this.relativeScales.length = 0;
        for (const root of this.sortedRoots()) {
            const scale = snapping.effectiveScale(root.settings.requestedScale(displayScale));
            const rootIndex = index.beginRoot(root.entity, scale, root.settings.blocksGameInput, root.settings.coversWholeScreen);
            this.copyStyles(root.slot, rootIndex);
            this.pushChildren(root.slot, rootIndex);
            this.appendStackedNodes(index, snapping);
            index.closeSubtrees(rootIndex);
        }
    }

    private sortedRoots(): readonly UiRootEntry[] {
        const order = this._rootOrder;
        order.clear();
        for (let slot = 0; slot < this._slotEntities.length; slot++) {
            if (this._slotIsRoot[slot]) order.add(slot, this._slotEntities[slot]);
        }
        order.sort(this._world);
        return order.roots;
    }

    private pushChildren(slot: number, treeIndex: number): void {
        const children = this._slotChildren[slot];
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
        this.relativeScales[treeIndex] = scale / parentScale;
    }

    private copyStyles(slot: number, treeIndex: number): void {
        this.containers[treeIndex] = this._slotContainers[slot];
        this.sizes[treeIndex] = this._slotSizes[slot];
        this.offsets[treeIndex] = this._slotOffsets[slot];
        this.texts[treeIndex] = this._slotTexts[slot];
        this.fields[treeIndex] = this._slotFields[slot];
        this.images[treeIndex] = this._slotImages[slot];
        this.scrolls[treeIndex] = this._slotScrolls[slot];
        this.boxes[treeIndex] = this._slotBoxes[slot];
        this.relativeScales[treeIndex] = UNSCALED;
    }
}

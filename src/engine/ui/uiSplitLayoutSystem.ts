import {EntityCommandBuffer, EntityCommandBufferSystem, System, Unchanged} from "../core";
import type {Entity} from "../core";
import {ComponentLookup} from "../core/entityArchetype";
import {RenderingSystemGroup} from "../rendering/renderingSystemGroup";
import {Children} from "../translation/children";
import type {UiDirection} from "./layout/flexStyle";
import {UiBox} from "./uiBox";
import {UiContentBox} from "./uiContentBox";
import {UiInteractable} from "./uiInteractable";
import {UiLayout} from "./uiLayout";
import {UiLayoutSystem} from "./uiLayoutSystem";
import {UiOffset} from "./uiOffset";
import {UiRect} from "./uiRect";
import {UiSize} from "./uiSize";
import {UiSplit} from "./uiSplit";
import type {UiSplitView} from "./uiSplit";
import {inFlowChildrenOf} from "./uiSplitChildren";
import {UiSplitHandle} from "./uiSplitHandle";
import {destroyUiSplitHandles, placeSplitHandle, splitHandleComponents, splitHandleName, splitHandlePlaced, splitHandlePlaces} from "./uiSplitHandles";
import type {SplitHandlePlace} from "./uiSplitHandles";
import {sameNumbers, splitLengths, splitMinimums, splitShares} from "./uiSplitLengths";
import {UiSplitState} from "./uiSplitState";
import {DEFAULT_SPLITTER_THICKNESS, splitThemeOf} from "./uiSplitTheme";
import {NOT_IN_TREE, UiTreeIndex} from "./uiTreeIndex";
import {UiDrawListSystem} from "./uiDrawListSystem";
import {UiPopupPlacementSystem} from "./uiPopupPlacementSystem";
import type {SystemCtor} from "../core/system";

const MAX_FIT_PASSES = 8;
const FILL_WEIGHT = 1;
const READ_ONLY = true;
const FIXED = "fixed";
const FILL = "fill";
const SPLIT_COMPONENTS = {read: {split: UiSplit, rect: UiRect, interactable: UiInteractable}, write: {state: UiSplitState}};
const EVERY_SPLIT = {includeEntity: true as const};

function fitsAlong(size: Readonly<UiSize>, axis: UiDirection, length: number): boolean {
    if (axis === "row") return size.widthMode === FIXED && size.width === length && size.heightMode === FILL;
    return size.heightMode === FIXED && size.height === length && size.widthMode === FILL;
}

function sizeAlong(size: UiSize, axis: UiDirection, length: number): void {
    if (axis === "row") {
        size.widthMode = FIXED;
        size.width = length;
        size.heightMode = FILL;
        size.height = FILL_WEIGHT;
        return;
    }
    size.heightMode = FIXED;
    size.height = length;
    size.widthMode = FILL;
    size.width = FILL_WEIGHT;
}

export class UiSplitLayoutSystem extends System {
    private readonly _splits = this.createEntityQuery([UiSplit, UiRect, UiSplitState, UiInteractable]);
    private readonly _sizes = new ComponentLookup(this, UiSize);
    private readonly _layouts = new ComponentLookup(this, UiLayout);
    private readonly _boxes = new ComponentLookup(this, UiBox);
    private readonly _offsets = new ComponentLookup(this, UiOffset);
    private readonly _buffer = new EntityCommandBuffer();
    private readonly _createdHandles: Entity[] = [];
    private readonly _children: Entity[] = [];
    private readonly _content = new UiContentBox();
    private _layout!: UiLayoutSystem;
    private _tree: UiTreeIndex | undefined;
    private _thickness = DEFAULT_SPLITTER_THICKNESS;
    private _resized = false;

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiPopupPlacementSystem, UiDrawListSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._splits);
        this.world.ensureSystemExists(EntityCommandBufferSystem);
        this._layout = this.world.getOrCreateSystem(UiLayoutSystem);
    }

    onUpdate() {
        this._thickness = splitThemeOf(this.world).thickness;
        for (let pass = 0; pass < MAX_FIT_PASSES; pass++) {
            this._tree = this.world.resources.tryGet(UiTreeIndex);
            if (this._tree === undefined) return;
            this._resized = false;
            this._splits.stream(SPLIT_COMPONENTS, EVERY_SPLIT).consume(({entity, split, rect, interactable, state}) => this.fit(entity, split, rect, interactable.disabled, state) ? undefined : Unchanged);
            this.attachCreatedHandles();
            if (!this._resized) return;
            this._layout.update();
        }
    }

    private fit(entity: Entity, split: UiSplitView, rect: Readonly<UiRect>, disabled: boolean, state: UiSplitState): boolean {
        const layout = this._layouts.tryGetComponent(entity, READ_ONLY);
        if (layout === undefined) return false;
        if (layout.direction !== split.axis || layout.gap !== this._thickness) {
            const written = this.entityManager.getComponent<UiLayout>(entity, UiLayout)!;
            written.direction = split.axis;
            written.gap = this._thickness;
            this._resized = true;
        }
        const node = this._tree!.indexOf(entity);
        if (node === NOT_IN_TREE) return false;
        const children = inFlowChildrenOf(this.entityManager, this._tree!, node, this._children);
        const content = this._content.measure(rect.x, rect.y, rect.width, rect.height, layout, this._boxes.tryGetComponent(entity, READ_ONLY));
        const inner = split.axis === "row" ? content.width : content.height;
        const refitted = !this.fitted(state, split, inner, children);
        if (refitted) {
            const count = children.length;
            const lengths = splitLengths(splitShares(split.sizes, count), splitMinimums(split.minimums, count), inner, this._thickness);
            for (let i = 0; i < count; i++) this.sizeChild(children[i], split.axis, lengths[i]);
            state.lengths = lengths;
            state.fittedSizes = [...split.sizes];
            state.fittedMinimums = [...split.minimums];
            state.fittedExtent = inner;
            state.fittedThickness = this._thickness;
        }
        return this.placeHandles(entity, split.axis, state, content, disabled) || refitted;
    }

    private placeHandles(entity: Entity, axis: UiDirection, state: UiSplitState, content: Readonly<UiContentBox>, disabled: boolean): boolean {
        const entityManager = this.entityManager;
        const places = splitHandlePlaces(axis, state.lengths, this._thickness, content);
        const handles = state.handles;
        if (handles.length !== places.length) {
            this.replaceHandles(entity, state, places, disabled);
            this._resized = true;
            return true;
        }
        for (let gap = 0; gap < handles.length; gap++) {
            const offset = this._offsets.tryGetComponent(handles[gap], READ_ONLY), size = this._sizes.tryGetComponent(handles[gap], READ_ONLY);
            if (offset === undefined || size === undefined || splitHandlePlaced(offset, size, places[gap])) continue;
            placeSplitHandle(entityManager.getComponent<UiOffset>(handles[gap], UiOffset)!, entityManager.getComponent<UiSize>(handles[gap], UiSize)!, places[gap]);
            this._resized = true;
        }
        return false;
    }

    private replaceHandles(entity: Entity, state: UiSplitState, places: readonly SplitHandlePlace[], disabled: boolean): void {
        const entityManager = this.entityManager, buffer = this._buffer, created = this._createdHandles;
        const children = entityManager.getComponent<Children>(entity, Children);
        if (children !== undefined) for (const handle of state.handles) children.removeChildKeepingOrder(handle);
        destroyUiSplitHandles(entityManager, buffer, state);
        const name = splitHandleName(entityManager, entity);
        state.handles = places.map((place, gap) => {
            const handle = buffer.createEntity(name, splitHandleComponents(entity, gap, place, disabled));
            created.push(handle);
            return handle;
        });
    }

    private attachCreatedHandles(): void {
        if (this._buffer.isEmpty) return;
        const entityManager = this.entityManager, created = this._createdHandles;
        this._buffer.playback(entityManager);
        for (let i = 0; i < created.length; i++) {
            const split = entityManager.getComponent<UiSplitHandle>(created[i], UiSplitHandle)!.split;
            entityManager.getComponent<Children>(split, Children)?.addChild(created[i]);
        }
        created.length = 0;
    }

    private fitted(state: Readonly<UiSplitState>, split: UiSplitView, inner: number, children: readonly Entity[]): boolean {
        if (state.fittedExtent !== inner || state.fittedThickness !== this._thickness || state.lengths.length !== children.length) return false;
        if (!sameNumbers(state.fittedSizes, split.sizes) || !sameNumbers(state.fittedMinimums, split.minimums)) return false;
        for (let i = 0; i < children.length; i++) {
            const size = this._sizes.tryGetComponent(children[i], READ_ONLY);
            if (size === undefined || !fitsAlong(size, split.axis, state.lengths[i])) return false;
        }
        return true;
    }

    private sizeChild(child: Entity, axis: UiDirection, length: number): void {
        const size = this._sizes.tryGetComponent(child, READ_ONLY);
        if (size === undefined) {
            const added = new UiSize();
            sizeAlong(added, axis, length);
            this.world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer().addComponent(child, added);
            return;
        }
        if (fitsAlong(size, axis, length)) return;
        sizeAlong(this.entityManager.getComponent<UiSize>(child, UiSize)!, axis, length);
        this._resized = true;
    }
}

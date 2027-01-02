import {TextColor} from "../../rendering/textColor";
import {AXIS_X, AXIS_Y} from "../layout/flexAxis";
import {uiBoxDrawsInAnyState} from "../node/uiBox";
import type {UiBox} from "../node/uiBox";
import {UI_HIT_TEST_MODES} from "./uiHitTest";
import type {UiHitTest} from "./uiHitTest";
import type {UiImage} from "../node/uiImage";
import type {UiInteractable} from "./uiInteractable";
import {UI_RECT_CLIP_BOTTOM, UI_RECT_CLIP_LEFT, UI_RECT_CLIP_RIGHT, UI_RECT_CLIP_TOP, UI_RECT_FLOATS, UI_RECT_HEIGHT, UI_RECT_WIDTH, UI_RECT_X, UI_RECT_Y} from "../node/uiRect";
import type {UiRect} from "../node/uiRect";
import {filledExtentOn, filledStartOn} from "../node/uiScreenEdges";
import {showsScrollbar, UiPointerScrollbars} from "./uiPointerScrollbars";
import type {UiScaleSnapping} from "../node/uiScaleSnapping";
import type {UiScroll} from "../node/uiScroll";
import {snappedUiEdge} from "../node/uiSnapping";
import type {UiText} from "../node/uiText";
import type {UiTextField} from "../textField/uiTextField";
import {NO_PARENT_INDEX} from "../node/uiTreeIndex";
import type {UiTreeIndex} from "../node/uiTreeIndex";

export const NO_HIT = -1;

export const NO_POINTER_FLAGS = 0;
export const POINTER_NODE_PRESENT = 1;
export const POINTER_NODE_HITTABLE = 2;
export const POINTER_NODE_INTERACTIVE = 4;
export const POINTER_NODE_DISABLED = 8;
export const POINTER_NODE_HOVERABLE = 16;
export const POINTER_NODE_DECLARES_PRESS = 32;
export const POINTER_NODE_DECLARES_CLICK = 64;
export const POINTER_NODE_DECLARES_DRAG = 128;
export const POINTER_NODE_DECLARES_WHEEL = 256;
export const POINTER_NODE_IGNORES_HITS = 512;
export const POINTER_NODE_HAS_SCROLLBAR = 1024;
export const POINTER_NODE_TEXT_FIELD = 2048;
export const POINTER_NODE_ACCEPTS_PRESS = 160;
export const POINTER_SCROLLBAR_ACCEPTS = 416;
export const POINTER_TEXT_FIELD_INTEREST = 224;

const INITIAL_CAPACITY_NODES = 16;
const CAPACITY_GROWTH_FACTOR = 2;
const DEVICE_POSITION_EPSILON = 1e-6;
const NO_SCALE = 0;
const NO_REACH = 0;
const TAKES_TOUCH = POINTER_NODE_DECLARES_CLICK | POINTER_NODE_ACCEPTS_PRESS;
const KEEPS_TOUCH = TAKES_TOUCH | POINTER_NODE_DECLARES_WHEEL;

export interface PointerNodeComponents {
    readonly interactable: Readonly<UiInteractable> | undefined;
    readonly scroll: Readonly<UiScroll> | undefined;
    readonly box: Readonly<UiBox> | undefined;
    readonly text: Readonly<UiText> | undefined;
    readonly image: Readonly<UiImage> | undefined;
    readonly textField: Readonly<UiTextField> | undefined;
    readonly hitTest: Readonly<UiHitTest> | undefined;
}

function flagIf(condition: boolean, flag: number): number {
    return condition ? flag : NO_POINTER_FLAGS;
}

function textDraws(text: Readonly<UiText> | undefined): boolean {
    return text !== undefined && (text.text.length > 0 || !TextColor.isDefault(text.background));
}

export function pointerFlagsOf({interactable, scroll, box, text, image, textField, hitTest}: PointerNodeComponents): number {
    const isField = textField !== undefined;
    const interactive = interactable !== undefined || scroll !== undefined || isField;
    const draws = (box !== undefined && uiBoxDrawsInAnyState(box)) || textDraws(text) || image?.image !== undefined;
    const hitMode = hitTest?.mode ?? UI_HIT_TEST_MODES.auto;
    const ignoresHits = hitMode === UI_HIT_TEST_MODES.never;
    const hittable = hitMode === UI_HIT_TEST_MODES.always || (!ignoresHits && (interactive || draws));
    let flags = POINTER_NODE_PRESENT | flagIf(hittable, POINTER_NODE_HITTABLE) | flagIf(ignoresHits, POINTER_NODE_IGNORES_HITS) | flagIf(interactive, POINTER_NODE_INTERACTIVE);
    flags |= flagIf(scroll !== undefined, POINTER_NODE_DECLARES_WHEEL);
    flags |= flagIf(showsScrollbar(scroll), POINTER_NODE_HAS_SCROLLBAR) | flagIf(isField, POINTER_TEXT_FIELD_INTEREST | POINTER_NODE_TEXT_FIELD);
    if (interactable === undefined) return flags | flagIf(isField, POINTER_NODE_HOVERABLE);
    flags |= flagIf(interactable.press, POINTER_NODE_DECLARES_PRESS) | flagIf(interactable.click, POINTER_NODE_DECLARES_CLICK);
    flags |= flagIf(interactable.drag, POINTER_NODE_DECLARES_DRAG) | flagIf(interactable.wheel, POINTER_NODE_DECLARES_WHEEL);
    return flags | (interactable.disabled ? POINTER_NODE_DISABLED : POINTER_NODE_HOVERABLE);
}

export function devicePosition(uiUnits: number, deviceUnitsPerUiUnit: number): number {
    return Math.floor(uiUnits * deviceUnitsPerUiUnit + DEVICE_POSITION_EPSILON);
}

export class UiPointerNodes {
    private _count = 0;
    private _flags = new Uint16Array(INITIAL_CAPACITY_NODES);
    private _rects = new Float64Array(INITIAL_CAPACITY_NODES * UI_RECT_FLOATS);
    private _hitRoot = NO_HIT;
    private _hitScrollbar = false;
    private readonly _scrollbars = new UiPointerScrollbars();
    private readonly _touchReaches = new Map<number, Readonly<UiHitTest>>();

    public get flags(): Uint16Array {
        return this._flags;
    }

    public get hitRoot(): number {
        return this._hitRoot;
    }

    public get hitScrollbar(): boolean {
        return this._hitScrollbar;
    }

    public reset(count: number): void {
        this.ensureCapacity(count);
        this._count = count;
        this._flags.fill(NO_POINTER_FLAGS, 0, count);
        this._touchReaches.clear();
    }

    public setNode(node: number, rect: Readonly<UiRect>, filledEdges: number, flags: number, scroll: Readonly<UiScroll> | undefined, hitTest: Readonly<UiHitTest> | undefined): void {
        const rects = this._rects, base = node * UI_RECT_FLOATS;
        rects[base + UI_RECT_X] = filledStartOn(AXIS_X, filledEdges, rect.x, rect.clipLeft);
        rects[base + UI_RECT_Y] = filledStartOn(AXIS_Y, filledEdges, rect.y, rect.clipTop);
        rects[base + UI_RECT_WIDTH] = filledExtentOn(AXIS_X, filledEdges, rect.x, rect.width, rect.clipLeft, rect.clipRight);
        rects[base + UI_RECT_HEIGHT] = filledExtentOn(AXIS_Y, filledEdges, rect.y, rect.height, rect.clipTop, rect.clipBottom);
        rects[base + UI_RECT_CLIP_LEFT] = rect.clipLeft;
        rects[base + UI_RECT_CLIP_TOP] = rect.clipTop;
        rects[base + UI_RECT_CLIP_RIGHT] = rect.clipRight;
        rects[base + UI_RECT_CLIP_BOTTOM] = rect.clipBottom;
        this._flags[node] = flags;
        this._scrollbars.set(node, scroll);
        if (hitTest !== undefined && (hitTest.touchReachX > NO_REACH || hitTest.touchReachY > NO_REACH)) this._touchReaches.set(node, hitTest);
    }

    public writeTouchRects(tree: UiTreeIndex, screenWidth: number, screenHeight: number, rects: number[]): void {
        const {roots, rootBlocksGameInput} = tree;
        rects.length = 0;
        for (let slot = 0; slot < roots.length; slot++) if (rootBlocksGameInput[slot]) this.writeTouchRect(tree, roots[slot], screenWidth, screenHeight, rects);
        for (let node = 0; node < this._count; node++) {
            const flags = this._flags[node];
            if ((flags & POINTER_NODE_HITTABLE) !== NO_POINTER_FLAGS && (flags & KEEPS_TOUCH) !== NO_POINTER_FLAGS) this.writeTouchRect(tree, node, screenWidth, screenHeight, rects);
        }
    }

    private writeTouchRect(tree: UiTreeIndex, node: number, screenWidth: number, screenHeight: number, rects: number[]): void {
        const base = node * UI_RECT_FLOATS, values = this._rects, reach = this._touchReaches.get(node), reachX = reach?.touchReachX ?? NO_REACH, reachY = reach?.touchReachY ?? NO_REACH;
        if (node >= this._count || (this._flags[node] & POINTER_NODE_PRESENT) === NO_POINTER_FLAGS) return;
        const left = Math.max(values[base + UI_RECT_X], values[base + UI_RECT_CLIP_LEFT]), top = Math.max(values[base + UI_RECT_Y], values[base + UI_RECT_CLIP_TOP]);
        const right = Math.min(values[base + UI_RECT_X] + values[base + UI_RECT_WIDTH], values[base + UI_RECT_CLIP_RIGHT]), bottom = Math.min(values[base + UI_RECT_Y] + values[base + UI_RECT_HEIGHT], values[base + UI_RECT_CLIP_BOTTOM]);
        if (right <= left || bottom <= top) return;
        const perWidth = tree.scales[node] / screenWidth, perHeight = tree.scales[node] / screenHeight;
        rects.push((left - reachX) * perWidth, (top - reachY) * perHeight, (right - left + 2 * reachX) * perWidth, (bottom - top + 2 * reachY) * perHeight);
    }

    public ignoreHitsWithinIgnoringNodes(tree: UiTreeIndex): void {
        const flags = this._flags, parentIndex = tree.parentIndex;
        for (let node = 0; node < this._count; node++) {
            const parent = parentIndex[node];
            if (parent !== NO_PARENT_INDEX && (flags[parent] & POINTER_NODE_IGNORES_HITS) !== NO_POINTER_FLAGS) flags[node] |= POINTER_NODE_IGNORES_HITS;
            if ((flags[node] & POINTER_NODE_IGNORES_HITS) !== NO_POINTER_FLAGS) flags[node] &= ~POINTER_NODE_HITTABLE;
        }
    }

    public hitTest(tree: UiTreeIndex, snapping: UiScaleSnapping, screenX: number, screenY: number, lowestSlot: number): number {
        const roots = tree.roots, scales = tree.scales, subtreeEnd = tree.subtreeEnd, flags = this._flags;
        const lastNode = this._count - 1;
        let scale = NO_SCALE, unitX = 0, unitY = 0, deviceX = 0, deviceY = 0;
        for (let slot = roots.length - 1; slot >= lowestSlot; slot--) {
            const root = roots[slot];
            for (let node = Math.min(subtreeEnd[root] - 1, lastNode); node >= root; node--) {
                if ((flags[node] & POINTER_NODE_HITTABLE) === NO_POINTER_FLAGS) continue;
                if (scales[node] !== scale) {
                    scale = scales[node];
                    unitX = snapping.deviceUnitsPerUiUnitX(scale);
                    unitY = snapping.deviceUnitsPerUiUnitY(scale);
                    deviceX = devicePosition(screenX / scale, unitX);
                    deviceY = devicePosition(screenY / scale, unitY);
                }
                if (!this.covers(node, deviceX, deviceY, unitX, unitY)) continue;
                this._hitRoot = slot;
                this._hitScrollbar = (flags[node] & POINTER_NODE_HAS_SCROLLBAR) !== NO_POINTER_FLAGS && this._scrollbars.covers(node, deviceX, deviceY, unitX, unitY);
                return node;
            }
        }
        this._hitRoot = NO_HIT;
        this._hitScrollbar = false;
        return NO_HIT;
    }

    public reachedByTouch(tree: UiTreeIndex, screenX: number, screenY: number, lowestSlot: number, hit: number): number {
        if (this._touchReaches.size === 0 || this._hitScrollbar || this.takesTouch(tree, hit)) return hit;
        const roots = tree.roots, subtreeEnd = tree.subtreeEnd, frontSlot = Math.max(lowestSlot, this._hitRoot);
        let nearest = hit, nearestDistance = Number.POSITIVE_INFINITY;
        for (let slot = frontSlot; slot < roots.length; slot++) {
            for (const [node, reach] of this._touchReaches) {
                if (node < roots[slot] || node >= subtreeEnd[roots[slot]] || !this.isReachable(node)) continue;
                const distance = this.distanceWithinReach(node, reach, screenX / tree.scales[node], screenY / tree.scales[node]) * tree.scales[node];
                if (distance >= nearestDistance) continue;
                nearest = node;
                nearestDistance = distance;
                this._hitRoot = slot;
            }
        }
        return nearest;
    }

    public scrollbarAcceptor(scrollNode: number, declared: number): number {
        if (scrollNode === NO_HIT || (declared & POINTER_SCROLLBAR_ACCEPTS) === NO_POINTER_FLAGS) return NO_HIT;
        return (this._flags[scrollNode] & POINTER_NODE_DISABLED) === NO_POINTER_FLAGS ? scrollNode : NO_HIT;
    }

    public acceptor(tree: UiTreeIndex, origin: number, declared: number): number {
        if (origin === NO_HIT) return NO_HIT;
        const parentIndex = tree.parentIndex, flags = this._flags;
        for (let node = origin; node !== NO_PARENT_INDEX; node = parentIndex[node]) {
            const nodeFlags = flags[node];
            if ((nodeFlags & POINTER_NODE_PRESENT) === NO_POINTER_FLAGS || (nodeFlags & declared) === NO_POINTER_FLAGS) continue;
            return (nodeFlags & POINTER_NODE_DISABLED) === NO_POINTER_FLAGS ? node : NO_HIT;
        }
        return NO_HIT;
    }

    private takesTouch(tree: UiTreeIndex, hit: number): boolean {
        for (let node = hit; node !== NO_HIT && node !== NO_PARENT_INDEX; node = tree.parentIndex[node]) {
            if ((this._flags[node] & TAKES_TOUCH) !== NO_POINTER_FLAGS) return true;
        }
        return false;
    }

    private isReachable(node: number): boolean {
        return (this._flags[node] & POINTER_NODE_HITTABLE) !== NO_POINTER_FLAGS && (this._flags[node] & POINTER_NODE_DISABLED) === NO_POINTER_FLAGS;
    }

    private distanceWithinReach(node: number, {touchReachX, touchReachY}: Readonly<UiHitTest>, x: number, y: number): number {
        const rects = this._rects, base = node * UI_RECT_FLOATS, left = rects[base + UI_RECT_X], top = rects[base + UI_RECT_Y];
        const right = left + rects[base + UI_RECT_WIDTH], bottom = top + rects[base + UI_RECT_HEIGHT];
        const reaches = x >= Math.max(left - touchReachX, rects[base + UI_RECT_CLIP_LEFT]) && x < Math.min(right + touchReachX, rects[base + UI_RECT_CLIP_RIGHT])
            && y >= Math.max(top - touchReachY, rects[base + UI_RECT_CLIP_TOP]) && y < Math.min(bottom + touchReachY, rects[base + UI_RECT_CLIP_BOTTOM]);
        return reaches ? Math.hypot(Math.max(left - x, x - right, NO_REACH), Math.max(top - y, y - bottom, NO_REACH)) : Number.POSITIVE_INFINITY;
    }

    private covers(node: number, deviceX: number, deviceY: number, unitX: number, unitY: number): boolean {
        const rects = this._rects, base = node * UI_RECT_FLOATS;
        const x = rects[base + UI_RECT_X], y = rects[base + UI_RECT_Y];
        const left = Math.max(snappedUiEdge(x, unitX), snappedUiEdge(rects[base + UI_RECT_CLIP_LEFT], unitX));
        const right = Math.min(snappedUiEdge(x + rects[base + UI_RECT_WIDTH], unitX), snappedUiEdge(rects[base + UI_RECT_CLIP_RIGHT], unitX));
        if (deviceX < left || deviceX >= right) return false;
        const top = Math.max(snappedUiEdge(y, unitY), snappedUiEdge(rects[base + UI_RECT_CLIP_TOP], unitY));
        const bottom = Math.min(snappedUiEdge(y + rects[base + UI_RECT_HEIGHT], unitY), snappedUiEdge(rects[base + UI_RECT_CLIP_BOTTOM], unitY));
        return deviceY >= top && deviceY < bottom;
    }

    private ensureCapacity(count: number): void {
        if (count <= this._flags.length) return;
        let capacity = this._flags.length;
        while (capacity < count) capacity *= CAPACITY_GROWTH_FACTOR;
        this._flags = new Uint16Array(capacity);
        this._rects = new Float64Array(capacity * UI_RECT_FLOATS);
        this._scrollbars.ensureCapacity(capacity);
    }
}

import type {Component, Entity, EntityCommandBuffer, EntityManager} from "../../core";
import {NotSaved} from "../../scene/notSaved";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import type {UiDirection} from "../layout/flexStyle";
import type {UiContentBox} from "../node/uiContentBox";
import {UiFocusable} from "../input/uiFocusable";
import {UI_HIT_TEST_MODES, UiHitTest} from "../input/uiHitTest";
import {UiInteractable} from "../input/uiInteractable";
import {UiOffset} from "../node/uiOffset";
import {UiSize} from "../node/uiSize";
import {UiSplitHandle} from "./uiSplitHandle";
import {NO_SPLIT_HANDLES} from "./uiSplitState";
import type {UiSplitState} from "./uiSplitState";

const FIXED = "fixed";
const CONTENT_START = 0;
const NOT_A_CHILD = -1;
const UNNAMED_SPLIT = "split";
const HANDLE_NAME_SUFFIX = ".gap";

export interface SplitHandlePlace {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

export function splitHandleName(entityManager: EntityManager, split: Entity): string {
    return (entityManager.nameOf(split) ?? UNNAMED_SPLIT) + HANDLE_NAME_SUFFIX;
}

export function splitHandleComponents(split: Entity, gap: number, place: SplitHandlePlace, disabled: boolean): Component[] {
    const handle = new UiSplitHandle(), offset = new UiOffset(), size = new UiSize(), hitTest = new UiHitTest(), interactable = new UiInteractable();
    handle.split = split;
    handle.gap = gap;
    size.widthMode = FIXED;
    size.heightMode = FIXED;
    placeSplitHandle(offset, size, place);
    hitTest.mode = UI_HIT_TEST_MODES.never;
    interactable.click = false;
    interactable.disabled = disabled;
    return [handle, offset, size, hitTest, interactable, new UiFocusable(), new Parent(split), new NotSaved()];
}

export function splitHandlePlaces(axis: UiDirection, lengths: readonly number[], thickness: number, content: Readonly<UiContentBox>): SplitHandlePlace[] {
    const places: SplitHandlePlace[] = [];
    let along = CONTENT_START;
    for (let gap = 0; gap + 1 < lengths.length; gap++) {
        along += lengths[gap];
        places.push(axis === "row"
            ? {x: along, y: CONTENT_START, width: thickness, height: content.height}
            : {x: CONTENT_START, y: along, width: content.width, height: thickness});
        along += thickness;
    }
    return places;
}

export function placeSplitHandle(offset: UiOffset, size: UiSize, place: SplitHandlePlace): void {
    offset.x = place.x;
    offset.y = place.y;
    size.width = place.width;
    size.height = place.height;
}

export function splitHandlePlaced(offset: Readonly<UiOffset>, size: Readonly<UiSize>, place: SplitHandlePlace): boolean {
    return offset.x === place.x && offset.y === place.y && size.width === place.width && size.height === place.height;
}

export function orderSplitHandles(entityManager: EntityManager, split: Entity, handles: readonly Entity[]): void {
    const children = entityManager.getComponent<Children>(split, Children);
    if (children === undefined) return;
    const firstHandleIndex = children.children.length - handles.length;
    let last = true;
    for (let gap = 0; gap < handles.length; gap++) {
        const index = children.indexOf(handles[gap]);
        if (index === NOT_A_CHILD) return;
        if (index !== firstHandleIndex + gap) last = false;
    }
    if (last) return;
    for (const handle of handles) children.moveChild(handle, children.children.length - 1);
}

export function destroyUiSplitHandles(entityManager: EntityManager, buffer: EntityCommandBuffer, state: UiSplitState): void {
    for (const handle of state.handles) {
        if (entityManager.exists(handle)) buffer.destroyEntity(handle);
    }
    state.handles = NO_SPLIT_HANDLES;
}

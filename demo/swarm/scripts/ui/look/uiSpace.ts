import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {activeRenderBackend, coveredScreenEdgesOf, SCREEN_UNIT_HEIGHT_PER_WIDTH} from "@jsengine/engine/rendering";
import {Parent} from "@jsengine/engine/translation";
import {UI_SIZE_MODES, UiOffset, UiScale, UiScaleSnapping, UiSize} from "@jsengine/engine/ui";
import {SwarmArena, swarmUiScaleOf} from "../../arena/arena";

const CELLS_BACKEND = "cells";
const UNSCALED = 1;
const ONE_PIXEL = 1;
const WHOLE_SCREEN = 1;
const NO_ROWS = 0;
const UNBOUNDED = Number.POSITIVE_INFINITY;

export interface UiSpace {
    readonly columns: number;
    readonly rows: number;
}

export interface FitLimits extends UiSpace {
    readonly minScale: number;
    readonly maxScale: number;
}

export function drawsInCells(world: World): boolean {
    return activeRenderBackend(world) === CELLS_BACKEND;
}

export function screenSpaceOf(world: World): UiSpace {
    const arena = world.resources.tryGet(SwarmArena);
    if (arena === undefined || !arena.viewIsOnScreen) return {columns: UNBOUNDED, rows: UNBOUNDED};
    const uiScale = swarmUiScaleOf(world);
    return {columns: arena.view.widthUnits / uiScale, rows: arena.view.heightUnits / SCREEN_UNIT_HEIGHT_PER_WIDTH / uiScale};
}

export function uncoveredSpaceOf(world: World): UiSpace {
    const {columns, rows} = screenSpaceOf(world), {left, top, right, bottom} = coveredScreenEdgesOf(world);
    return {columns: columns * (WHOLE_SCREEN - left - right), rows: rows * (WHOLE_SCREEN - top - bottom)};
}

export function uiSpaceOf(world: World, root: Entity): UiSpace {
    const size = root === NULL_ENTITY ? undefined : world.entityManager.getComponent<UiSize>(root, UiSize), uncovered = uncoveredSpaceOf(world);
    if (size === undefined) return uncovered;
    return {
        columns: size.widthMode === UI_SIZE_MODES.fixed ? size.width : uncovered.columns,
        rows: size.heightMode === UI_SIZE_MODES.fixed ? size.height : uncovered.rows,
    };
}

export function uncoveredRowsAbove(world: World, root: Entity): number {
    const top = world.entityManager.getComponent<UiOffset>(root, UiOffset)?.y ?? NO_ROWS, {rows} = screenSpaceOf(world);
    return rows === UNBOUNDED ? top : top - rows * coveredScreenEdgesOf(world).top;
}

export function uiRootOf(world: World, entity: Entity): Entity {
    let root = entity;
    for (let parent = parentOf(world, root); parent !== NULL_ENTITY; parent = parentOf(world, root)) root = parent;
    return root;
}

export function enclosingScaleOf(world: World, entity: Entity): number {
    let scale = UNSCALED;
    for (let parent = parentOf(world, entity); parent !== NULL_ENTITY; parent = parentOf(world, parent)) scale *= ownScaleOf(world, parent);
    return scale;
}

export function fittedScale(fit: FitLimits, space: UiSpace): number {
    const fitting = Math.min(space.columns / fit.columns, space.rows / fit.rows);
    return Math.min(fit.maxScale, Math.max(fit.minScale, fitting));
}

export function scaleWithin(world: World, scale: number, enclosingScale: number): number {
    const snapping = world.resources.tryGet(UiScaleSnapping), displayScale = swarmUiScaleOf(world) * enclosingScale, wanted = scale * displayScale;
    const effective = snapping?.effectiveScale(wanted) ?? wanted;
    if (snapping === undefined || effective <= wanted) return scale;
    const pixels = snapping.deviceUnitsPerUiUnitX(effective);
    return effective * (pixels - ONE_PIXEL) / pixels / displayScale;
}

export function drawnScaleWithin(world: World, scale: number, enclosingScale: number): number {
    const snapping = world.resources.tryGet(UiScaleSnapping), displayScale = swarmUiScaleOf(world) * enclosingScale, within = scaleWithin(world, scale, enclosingScale);
    return snapping === undefined ? within : snapping.effectiveScale(within * displayScale) / displayScale;
}

export function pixelsPerColumnIn(world: World, entity: Entity): number {
    const snapping = world.resources.tryGet(UiScaleSnapping), scale = swarmUiScaleOf(world) * enclosingScaleOf(world, entity) * ownScaleOf(world, entity);
    return snapping === undefined ? scale : snapping.deviceUnitsPerUiUnitX(snapping.effectiveScale(scale));
}

export function uncoveredWidthPxOf(world: World, root: Entity): number {
    return uncoveredSpaceOf(world).columns * pixelsPerColumnIn(world, root);
}

export function ownScaleOf(world: World, entity: Entity): number {
    return drawsInCells(world) ? UNSCALED : world.entityManager.getComponent<UiScale>(entity, UiScale)?.scale ?? UNSCALED;
}

function parentOf(world: World, entity: Entity): Entity {
    return world.entityManager.getComponent<Parent>(entity, Parent)?.entity ?? NULL_ENTITY;
}

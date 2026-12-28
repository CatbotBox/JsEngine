import type {Entity, World} from "../../core";
import {coveredScreenEdgesOf} from "../../rendering/screenSafeArea";
import {AXIS_Y} from "../layout/flexAxis";
import {paddingOn} from "../layout/flexLayout";
import {borderInsetOf} from "../layout/flexStyle";
import {UiBox} from "./uiBox";
import {UiLayout} from "./uiLayout";
import {UiOffset} from "./uiOffset";
import {UiRect} from "./uiRect";
import {NO_PARENT_INDEX, NOT_IN_TREE, UiTreeIndex} from "./uiTreeIndex";

const NOTHING_COVERED = 0;
const NO_ROWS = 0;
const TOP_AND_BOTTOM = 2;
const GAPS_FEWER_THAN_PARTS = 1;

export interface UiColumnSpacing {
    readonly gap: number;
    readonly paddingY: number;
}

export interface UiCoveredEdgeFit {
    readonly roomy: UiColumnSpacing;
    readonly tightest: UiColumnSpacing;
    readonly frameRows?: number;
}

interface LaidOutColumn {
    readonly gaps: number;
    readonly partRows: number;
    readonly freeRows: number;
}

function ownPaddingRows(world: World, entity: Entity): number {
    const layout = world.entityManager.getComponent<UiLayout>(entity, UiLayout), inset = borderInsetOf(world.entityManager.getComponent<UiBox>(entity, UiBox));
    return layout === undefined ? inset * TOP_AND_BOTTOM : paddingOn(layout, inset, AXIS_Y);
}

function heightOf(world: World, entity: Entity): number {
    return world.entityManager.getComponent<UiRect>(entity, UiRect)?.height ?? NO_ROWS;
}

function laidOutColumn(world: World, column: Entity): LaidOutColumn | undefined {
    const tree = world.resources.tryGet(UiTreeIndex), node = tree?.indexOf(column) ?? NOT_IN_TREE;
    if (tree === undefined || node === NOT_IN_TREE || tree.parentIndex[node] === NO_PARENT_INDEX) return undefined;
    let root = node;
    while (tree.parentIndex[root] !== NO_PARENT_INDEX) root = tree.parentIndex[root];
    const {entities, scales, subtreeEnd} = tree, end = subtreeEnd[node];
    let parts = 0, partRows = NO_ROWS;
    for (let child = node + 1; child < end; child = subtreeEnd[child]) {
        if (world.entityManager.hasComponent(entities[child], UiOffset)) continue;
        partRows += heightOf(world, entities[child]) * scales[child] / scales[node];
        parts++;
    }
    const freeRows = (heightOf(world, entities[root]) - ownPaddingRows(world, entities[root])) * scales[root] / scales[node];
    return {gaps: Math.max(0, parts - GAPS_FEWER_THAN_PARTS), partRows, freeRows};
}

function fittingSpacing(world: World, column: Entity, {roomy, tightest, frameRows = NO_ROWS}: UiCoveredEdgeFit): UiColumnSpacing {
    const laidOut = laidOutColumn(world, column);
    if (laidOut === undefined) return roomy;
    const {gaps, partRows, freeRows} = laidOut, borderRows = borderInsetOf(world.entityManager.getComponent<UiBox>(column, UiBox));
    const missingRows = partRows + roomy.gap * gaps + (roomy.paddingY + borderRows + frameRows) * TOP_AND_BOTTOM - freeRows;
    if (missingRows <= NO_ROWS) return roomy;
    const rowsInGaps = (roomy.gap - tightest.gap) * gaps;
    if (missingRows <= rowsInGaps) return {gap: roomy.gap - missingRows / gaps, paddingY: roomy.paddingY};
    return {gap: tightest.gap, paddingY: Math.max(tightest.paddingY, roomy.paddingY - (missingRows - rowsInGaps) / TOP_AND_BOTTOM)};
}

export function fitBetweenCoveredEdges(world: World, column: Entity, fit: UiCoveredEdgeFit): void {
    const layout = world.entityManager.getComponent<UiLayout>(column, UiLayout);
    if (layout === undefined) return;
    const {top, bottom} = coveredScreenEdgesOf(world), {gap, paddingY} = top + bottom > NOTHING_COVERED ? fittingSpacing(world, column, fit) : fit.roomy;
    if (layout.gap !== gap) layout.gap = gap;
    if (layout.paddingTop !== paddingY) layout.paddingTop = paddingY;
    if (layout.paddingBottom !== paddingY) layout.paddingBottom = paddingY;
}

import type {Entity, World} from "@jsengine/engine/core";
import {UiLayout, UiSize} from "@jsengine/engine/ui";
import {SwarmUiFit} from "../../look/lookComponents";
import {drawsInCells, fittedScale, uncoveredSpaceOf} from "../../look/uiSpace";

const UNSCALED = 1;
const NO_GAP_ROWS = 0;
const ROWS_AROUND_LIST = 7;
const LOOSE_ROWS_AROUND_LIST = 8;
const MIN_LIST_ROWS = 3;

export function fitControlsList(world: World, panel: Entity, list: Entity, controlRows: number): void {
    const entities = world.entityManager, size = entities.getComponent<UiSize>(list, UiSize), fit = entities.getComponent<SwarmUiFit>(panel, SwarmUiFit);
    const screen = uncoveredSpaceOf(world), inCells = drawsInCells(world), gap = entities.getComponent<UiLayout>(list, UiLayout)?.gap ?? NO_GAP_ROWS;
    if (size === undefined || !Number.isFinite(screen.rows)) return;
    const rows = Math.floor(screen.rows / (inCells || fit === undefined ? UNSCALED : fittedScale(fit, screen))) - (inCells ? ROWS_AROUND_LIST : LOOSE_ROWS_AROUND_LIST);
    const height = Math.max(MIN_LIST_ROWS, Math.min(controlRows + (controlRows - 1) * gap, rows));
    if (size.height !== height) size.height = height;
}

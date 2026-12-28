import type {Entity, World} from "@jsengine/engine/core";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "@jsengine/engine/rendering";
import {SwarmUprightFit} from "./lookComponents";
import {drawsInCells, screenSpaceOf} from "./uiSpace";
import type {FitLimits} from "./uiSpace";

export function isScreenUpright(world: World): boolean {
    const {columns, rows} = screenSpaceOf(world);
    return !drawsInCells(world) && rows * SCREEN_UNIT_HEIGHT_PER_WIDTH > columns;
}

export function uprightFitOf(world: World, panel: Entity): Readonly<SwarmUprightFit> | undefined {
    return isScreenUpright(world) ? world.entityManager.getComponent<SwarmUprightFit>(panel, SwarmUprightFit) : undefined;
}

export function fitLimitsOf(world: World, panel: Entity, fit: FitLimits): FitLimits {
    const upright = uprightFitOf(world, panel);
    return upright === undefined ? fit : {columns: upright.columns, rows: upright.rows, minScale: fit.minScale, maxScale: fit.maxScale};
}

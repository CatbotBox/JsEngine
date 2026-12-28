import type {Entity, World} from "@jsengine/engine/core";
import {SwarmOfferedFit, SwarmUiFit} from "./lookComponents";

export function applyOfferedFit(world: World, entity: Entity): void {
    const entities = world.entityManager, offered = entities.getComponent<SwarmOfferedFit>(entity, SwarmOfferedFit), fit = entities.getComponent<SwarmUiFit>(entity, SwarmUiFit);
    if (offered === undefined || fit === undefined || fit.rows === offered.rows) return;
    fit.rows = offered.rows;
    fit.minScale = offered.minScale;
}

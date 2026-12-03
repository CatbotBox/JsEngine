import {commandBufferOf} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {SwarmConfig} from "../../generated/config";
import {spawnShipEffect} from "../fx/effects";

const PICK_BURST_FIELD = "SwarmConfig.effects.augmentPicked";

export function presentPickBursts(world: World, ships: readonly ShipSpot[]): void {
    const buffer = commandBufferOf(world), prefab = world.resources.get(SwarmConfig).effects.augmentPicked;
    for (const ship of ships) spawnShipEffect(buffer, world, prefab, PICK_BURST_FIELD, ship.entity, ship.x, ship.y);
}

export interface ShipSpot {
    readonly entity: Entity;
    readonly x: number;
    readonly y: number;
}

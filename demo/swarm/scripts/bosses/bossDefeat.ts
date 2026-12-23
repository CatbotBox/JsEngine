import type {Entity, EntityCommandBuffer, World} from "@jsengine/engine/core";
import {rumbleEveryPad} from "@jsengine/engine/input";
import {shakeCamera} from "@jsengine/engine/cameraControllers/2d";
import {SphereCollider} from "@jsengine/engine/physics";
import {LocalPosition} from "@jsengine/engine/translation";
import {ExplosionChain} from "./bossComponents";
import {SwarmEffect} from "../fx/fxComponents";
import {SwarmConfig, SwarmState} from "../../generated/config";
import {isNetworked} from "../session";
import {playBossDefeatedSound} from "../audio/sounds";
import {startHitStop} from "../fx/impactFeel";
import {bossOf} from "./bossActions";

const MIN_EXPLOSIONS = 1;
const NO_RADIUS = 0;
const CHAIN_ENTITY_NAME = "boss explosion";

export function presentBossDefeat(buffer: EntityCommandBuffer, world: World, x: number, y: number, radiusUnits: number): void {
    const config = world.resources.get(SwarmConfig), defeat = config.bosses.defeat;
    const chain = new ExplosionChain();
    chain.xUnits = x;
    chain.yUnits = y;
    chain.radiusUnits = radiusUnits;
    chain.remaining = Math.max(MIN_EXPLOSIONS, defeat.explosions);
    chain.intervalMs = defeat.durationMs / chain.remaining;
    buffer.createEntity(CHAIN_ENTITY_NAME, [chain, new SwarmEffect()]);
    shakeCamera(world, defeat.shake);
    if (!isNetworked(world)) startHitStop(world.resources.get(SwarmState), defeat.hitStopMs);
    playBossDefeatedSound(world);
    rumbleEveryPad(world, config.bossDefeatedRumble);
}

export function presentDefeatIfBoss(buffer: EntityCommandBuffer, world: World, entity: Entity): void {
    if (bossOf(world, entity) === undefined) return;
    const position = world.entityManager.getComponent<LocalPosition>(entity, LocalPosition);
    if (position === undefined) return;
    const radius = world.entityManager.getComponent<SphereCollider>(entity, SphereCollider)?.radiusUnits ?? NO_RADIUS;
    presentBossDefeat(buffer, world, position.x, position.y, radius);
}

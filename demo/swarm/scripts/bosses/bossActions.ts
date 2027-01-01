import type {Entity, EntityCommandBuffer, World} from "@jsengine/engine/core";
import {LocalPosition} from "@jsengine/engine/translation";
import {Velocity} from "@jsengine/engine/motion";
import {PrefabSpawner} from "@jsengine/engine/scene";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {Boss} from "./bossComponents";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../generated/resources";
import type {TwinLancersConfig} from "../../generated/resources";
import {scaledEnemyCount, SwarmArena} from "../arena/arena";
import {ShipTargets} from "../player/shipTargets";
import {waveEscortCapScaleOf} from "../waves/teamScaling";

export const RAD_PER_DEGREE = Math.PI / 180;
const NO_RADIUS = 0;

export function bossOf(world: World, entity: Entity): Boss | undefined {
    return world.entityManager.getComponent<Boss>(entity, Boss);
}

export function bossesAct(world: World): boolean {
    return world.resources.get(SwarmState).phase === SwarmPhase.Playing && world.resources.getOrCreate(ShipTargets).count > 0;
}

export function arenaLimitOf(halfExtentUnits: number, radiusUnits: number): number {
    return Math.max(NO_RADIUS, halfExtentUnits - radiusUnits);
}

export function clampedTo(value: number, limit: number): number {
    return Math.min(limit, Math.max(-limit, value));
}

export function lancerOrbitRadiusUnits(arena: SwarmArena, lancers: TwinLancersConfig, bodyRadiusUnits: number): number {
    return Math.min(lancers.orbitRadiusUnits * arena.patternScale, arenaLimitOf(Math.min(arena.halfWidthUnits, arena.halfHeightUnits), bodyRadiusUnits));
}

export function maxEnemiesAliveOf(world: World): number {
    return scaledEnemyCount(world.resources.get(SwarmConfig).bosses.maxEnemiesAlive, world.resources.get(SwarmArena).escortScale * waveEscortCapScaleOf(world));
}

export function fireEnemyShot(buffer: EntityCommandBuffer, world: World, prefab: PrefabAsset, x: number, y: number, angleRad: number, speedUnitsPerSecond: number): void {
    const shot = world.resources.get(PrefabSpawner).spawn(buffer, prefab);
    const velocity = shot.rootComponent(Velocity);
    velocity.xUnitsPerSecond = Math.cos(angleRad) * speedUnitsPerSecond;
    velocity.yUnitsPerSecond = Math.sin(angleRad) * speedUnitsPerSecond;
    const position = shot.rootComponent(LocalPosition);
    position.x = x;
    position.y = y;
}

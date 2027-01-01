import type {Entity, EntityCommandBuffer, World} from "@jsengine/engine/core";
import {LocalPosition} from "@jsengine/engine/translation";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import type {PrefabAsset, PrefabTemplate, SpawnedPrefab} from "@jsengine/engine/scene";
import {FULL_TURN_RAD, seededRandomOf} from "@jsengine/engine/math";
import type {Random} from "@jsengine/engine/math";
import {Dasher, Spitter, Splitter, Weaver} from "./enemyKindComponents";
import {Enemy, Scatter} from "./enemyComponents";
import {SwarmConfig} from "../../generated/resources";
import {SWARM_CONFIG_FILE} from "../session";
import {difficultyOf, scaledHitPoints} from "../flow/runOptions";

const SPLITTER_SPAWN_FIELD = "Splitter.spawn";

export function desyncEnemy(spawned: SpawnedPrefab, template: PrefabTemplate, random: Random): void {
    if (template.rootComponentDefaults(Weaver) !== undefined) spawned.rootComponent(Weaver).phaseRad = random.next() * FULL_TURN_RAD;
    if (template.rootComponentDefaults(Dasher) !== undefined) {
        const dasher = spawned.rootComponent(Dasher);
        dasher.phaseRemainingMs = random.next() * dasher.driftMs;
    }
    if (template.rootComponentDefaults(Spitter) !== undefined) {
        const spitter = spawned.rootComponent(Spitter);
        spitter.cooldownMs = random.next() * spitter.fireIntervalMs;
    }
}

export function spawnScatteredAt(buffer: EntityCommandBuffer, world: World, prefab: PrefabAsset, x: number, y: number, angleRad: number, speedUnitsPerSecond: number, scatterMs: number): void {
    const spawned = world.resources.get(PrefabSpawner).spawn(buffer, prefab);
    const enemy = spawned.rootComponent(Enemy);
    enemy.hitPoints = scaledHitPoints(enemy.hitPoints, difficultyOf(world).enemyHitPointsMultiplier);
    const position = spawned.rootComponent(LocalPosition);
    position.x = x;
    position.y = y;
    const scatter = new Scatter();
    scatter.xUnitsPerSecond = Math.cos(angleRad) * speedUnitsPerSecond;
    scatter.yUnitsPerSecond = Math.sin(angleRad) * speedUnitsPerSecond;
    scatter.remainingMs = scatterMs;
    buffer.addComponent(spawned.root, scatter);
}

export function splitIfSplitter(buffer: EntityCommandBuffer, world: World, entity: Entity, x: number, y: number): void {
    const splitter = world.entityManager.getComponent<Splitter>(entity, Splitter);
    if (splitter === undefined) return;
    const prefab = requirePrefab(splitter.spawn, SPLITTER_SPAWN_FIELD, SWARM_CONFIG_FILE);
    const firstAngle = seededRandomOf(world, world.resources.get(SwarmConfig).randomSeed).next() * FULL_TURN_RAD;
    for (let child = 0; child < splitter.spawnCount; child++) {
        const angle = firstAngle + child * FULL_TURN_RAD / splitter.spawnCount;
        spawnScatteredAt(buffer, world, prefab, x, y, angle, splitter.scatterSpeedUnitsPerSecond, splitter.scatterMs);
    }
}

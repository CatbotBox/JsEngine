import type {EntityCommandBuffer, World} from "@jsengine/engine/core";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import type {Rgb} from "@jsengine/engine/scene";
import {Lifetime, Velocity} from "@jsengine/engine/motion";
import {FULL_TURN_RAD, MS_PER_SECOND, Random} from "@jsengine/engine/math";
import {SwarmConfig} from "../../generated/config";
import type {SparkConfig} from "../../generated/config";
import {SWARM_CONFIG_FILE} from "../session";
import {scatterDebris} from "../looks/motes";
import {shockwaveFor, spawnEffectAt} from "../fx/effects";

const SHOCKWAVE_PREFAB_FIELD = "SwarmConfig.bomb.shockwaves[].prefab";
const SHIP_HIT_FIELD = "SwarmConfig.effects.shipHit";
const EFFECTS_SEED = 1;

class EffectsRandom extends Random {
    public constructor() {
        super(EFFECTS_SEED);
    }
}

export function spawnSparks(buffer: EntityCommandBuffer, world: World, sparks: SparkConfig, x: number, y: number, count: number, reachUnits: number): void {
    const random = world.resources.getOrCreate(EffectsRandom), spawner = world.resources.get(PrefabSpawner);
    const prefab = requirePrefab(sparks.prefab, "SwarmConfig.sparks.prefab", SWARM_CONFIG_FILE);
    const tints = sparks.tints;
    for (let i = 0; i < count; i++) {
        const angle = random.next() * FULL_TURN_RAD;
        const lifetimeMs = random.between(sparks.minLifetimeMs, sparks.maxLifetimeMs);
        const speed = reachUnits * random.between(sparks.minReachFraction, sparks.maxReachFraction) * MS_PER_SECOND / lifetimeMs;
        const spark = spawner.spawn(buffer, prefab);
        const velocity = spark.rootComponent(Velocity);
        velocity.xUnitsPerSecond = Math.cos(angle) * speed;
        velocity.yUnitsPerSecond = Math.sin(angle) * speed;
        const lifetime = spark.rootComponent(Lifetime);
        lifetime.durationMs = lifetimeMs;
        lifetime.remainingMs = lifetimeMs;
        if (tints.length > 0) spark.rootComponent(Sprite).tint = tints[random.indexBelow(tints.length)];
        const position = spark.rootComponent(LocalPosition);
        position.x = x;
        position.y = y;
    }
}

export function spawnShockwave(buffer: EntityCommandBuffer, world: World, x: number, y: number, radiusUnits: number): void {
    const variant = shockwaveFor(world.resources.get(SwarmConfig).bomb.shockwaves, radiusUnits);
    spawnEffectAt(buffer, world, variant.prefab, SHOCKWAVE_PREFAB_FIELD, x, y);
}

export function spawnShipHit(buffer: EntityCommandBuffer, world: World, x: number, y: number): void {
    spawnEffectAt(buffer, world, world.resources.get(SwarmConfig).effects.shipHit, SHIP_HIT_FIELD, x, y);
}

export function spawnExplosionAt(buffer: EntityCommandBuffer, world: World, x: number, y: number, debrisTint: Rgb): void {
    const config = world.resources.get(SwarmConfig), prefab = requirePrefab(config.explosion.prefab, "SwarmConfig.explosion.prefab", SWARM_CONFIG_FILE);
    scatterDebris(world, x, y, config.motes.shardsPerExplosion, debrisTint);
    const position = world.resources.get(PrefabSpawner).spawn(buffer, prefab).rootComponent(LocalPosition);
    position.x = x;
    position.y = y;
}

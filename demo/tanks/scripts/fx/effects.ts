import {Resource} from "@jsengine/engine/core";
import type {EntityCommandBuffer, World} from "@jsengine/engine/core";
import {TweenSpriteOpacity, TweenSpriteTint} from "@jsengine/engine/animation";
import {FULL_TURN_RAD, Random} from "@jsengine/engine/math";
import {Lifetime, Velocity} from "@jsengine/engine/motion";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import type {BurstConfig} from "../../generated/config";
import {TANKS_CONFIG_FILE} from "../session";

const BURST_PREFAB_FIELD = "TanksConfig.effects.*[].prefab";
const FADED_OPACITY = 0;
const NO_TINTS = 0;
const NO_RISE = 0;

export class TanksEffects extends Resource {
    private readonly _random = new Random();

    public spawnBursts(world: World, buffer: EntityCommandBuffer, seed: number, bursts: readonly BurstConfig[], x: number, y: number, riseUnitsPerSecond: number = NO_RISE): void {
        this._random.reseedIfChanged(seed);
        for (const burst of bursts) this.spawnBurst(world, buffer, burst, x, y, riseUnitsPerSecond);
    }

    private spawnBurst(world: World, buffer: EntityCommandBuffer, burst: BurstConfig, x: number, y: number, riseUnitsPerSecond: number): void {
        const random = this._random, spawner = world.resources.get(PrefabSpawner), prefab = requirePrefab(burst.prefab, BURST_PREFAB_FIELD, TANKS_CONFIG_FILE);
        for (let i = 0; i < burst.count; i++) {
            const angle = random.next() * FULL_TURN_RAD;
            const speed = random.between(burst.minSpeedUnitsPerSecond, burst.maxSpeedUnitsPerSecond);
            const lifetimeMs = random.between(burst.minLifetimeMs, burst.maxLifetimeMs);
            const spawned = spawner.spawn(buffer, prefab);
            const position = spawned.rootComponent(LocalPosition);
            position.x = x;
            position.y = y;
            const velocity = spawned.rootComponent(Velocity);
            velocity.xUnitsPerSecond = Math.cos(angle) * speed;
            velocity.yUnitsPerSecond = Math.sin(angle) * speed - riseUnitsPerSecond;
            const lifetime = spawned.rootComponent(Lifetime);
            lifetime.durationMs = lifetime.remainingMs = lifetimeMs;
            if (burst.tints.length > NO_TINTS) spawned.rootComponent(Sprite).tint = burst.tints[random.indexBelow(burst.tints.length)];
            TweenSpriteTint.start(buffer, spawned.root, burst.endRgb, lifetimeMs);
            TweenSpriteOpacity.start(buffer, spawned.root, FADED_OPACITY, lifetimeMs);
        }
    }
}

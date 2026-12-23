import {Resource} from "@jsengine/engine/core";
import type {EntityCommandBuffer, World} from "@jsengine/engine/core";
import {TweenSpriteOpacity, TweenSpriteTint} from "@jsengine/engine/animation";
import {FULL_TURN_RAD, Random} from "@jsengine/engine/math";
import {Lifetime, Velocity} from "@jsengine/engine/motion";
import {WHITE_RGB} from "@jsengine/engine/rendering";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import type {BurstConfig} from "../../generated/config";
import {effectSheetOf} from "../art/effectArt";
import {fineArtOf} from "../art/tanksArt";
import {directionIndexOf, RAD_PER_DIRECTION} from "../directions";
import {FlyingPiece, TanksEffect} from "../look/lookComponents";
import {TANKS_CONFIG_FILE} from "../session";

const BURST_PREFAB_FIELD = "TanksConfig.effects.*[].prefab";
export const FADED_OPACITY = 0;
const NO_TINTS = 0;
const NO_RISE = 0;
const NO_DIRECTION = 0;
const NO_REST = 0;
const STILL = 0;
const VARIANTS = 16;
const JUST_BEGUN = 0;

export class TanksEffects extends Resource {
    private readonly _randomByBursts = new Map<readonly BurstConfig[], Random>();

    public spawnBursts(world: World, buffer: EntityCommandBuffer, seed: number, bursts: readonly BurstConfig[], x: number, y: number, riseUnitsPerSecond: number = NO_RISE, direction: number = NO_DIRECTION): void {
        const random = this.randomOf(bursts);
        random.reseedIfChanged(seed);
        for (const burst of bursts) this.spawnBurst(world, buffer, random, burst, x, y, riseUnitsPerSecond, direction);
    }

    private randomOf(bursts: readonly BurstConfig[]): Random {
        let random = this._randomByBursts.get(bursts);
        if (random === undefined) this._randomByBursts.set(bursts, random = new Random());
        return random;
    }

    private spawnBurst(world: World, buffer: EntityCommandBuffer, random: Random, burst: BurstConfig, x: number, y: number, riseUnitsPerSecond: number, direction: number): void {
        const art = fineArtOf(world), spawner = world.resources.get(PrefabSpawner), prefab = requirePrefab(burst.prefab, BURST_PREFAB_FIELD, TANKS_CONFIG_FILE);
        const restMs = spawner.templateOf(prefab).rootComponentDefaults(FlyingPiece)?.restMs ?? NO_REST, fadesInFlight = restMs === NO_REST;
        for (let i = 0; i < burst.count; i++) {
            const angle = random.next() * FULL_TURN_RAD;
            const speed = random.between(burst.minSpeedUnitsPerSecond, burst.maxSpeedUnitsPerSecond);
            const lifetimeMs = random.between(burst.minLifetimeMs, burst.maxLifetimeMs) + restMs;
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
            const effect = spawned.rootComponent(TanksEffect), sheet = effectSheetOf(effect.look);
            effect.direction = speed === STILL ? direction : directionIndexOf(angle / RAD_PER_DIRECTION);
            effect.variant = random.indexBelow(VARIANTS);
            if (art !== undefined && sheet !== undefined) {
                const sprite = spawned.rootComponent(Sprite);
                sprite.image = art.effect(effect.look, effect.variant, JUST_BEGUN, effect.direction);
                if (sheet.fades && fadesInFlight) TweenSpriteOpacity.start(buffer, spawned.root, FADED_OPACITY, lifetimeMs);
                if (sheet.ownColours) sprite.tint = WHITE_RGB;
                else TweenSpriteTint.start(buffer, spawned.root, burst.endRgb, lifetimeMs);
                continue;
            }
            TweenSpriteTint.start(buffer, spawned.root, burst.endRgb, lifetimeMs);
            if (fadesInFlight) TweenSpriteOpacity.start(buffer, spawned.root, FADED_OPACITY, lifetimeMs);
        }
    }
}

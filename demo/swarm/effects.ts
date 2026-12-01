import {System} from "@jsengine/engine/core";
import type {EntityCommandBuffer, World} from "@jsengine/engine/core";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {PrefabSpawner} from "@jsengine/engine/scene";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {SpriteAnimation} from "./components";
import {SPRITE_ANIMATION_PRIORITY} from "./frameOrder";
import {commandBufferOf, requirePrefab, simulationStepMs} from "./simulation";
import {SWARM_CONFIG_FILE, SwarmConfig} from "./config";
import type {BombEffectVariant, EffectsConfig} from "./config";

const FIRST_FRAME = 0;
const BOMB_EFFECT_FIELD = "effects.bomb";

export type EffectName = {[K in keyof EffectsConfig]: EffectsConfig[K] extends PrefabAsset | undefined ? K : never}[keyof EffectsConfig];

function spawnAnimation(buffer: EntityCommandBuffer, world: World, prefab: PrefabAsset, x: number, y: number): void {
    const spawned = world.resources.get(PrefabSpawner).spawn(buffer, prefab);
    spawned.rootComponent(Sprite).image = spawned.rootComponent(SpriteAnimation).frames[FIRST_FRAME];
    const position = spawned.rootComponent(LocalPosition);
    position.x = x;
    position.y = y;
}

export function spawnEffect(buffer: EntityCommandBuffer, world: World, effect: EffectName, x: number, y: number): void {
    spawnAnimation(buffer, world, requirePrefab(world.resources.get(SwarmConfig).effects[effect], `effects.${effect}`), x, y);
}

export function bombEffectFor(variants: readonly BombEffectVariant[], radiusUnits: number): BombEffectVariant {
    if (variants.length === 0) throw new Error(`SwarmConfig.${BOMB_EFFECT_FIELD} is empty: list at least one bomb ring variant in ${SWARM_CONFIG_FILE}`);
    let closest = variants[0];
    for (const variant of variants) {
        if (Math.abs(variant.radiusUnits - radiusUnits) < Math.abs(closest.radiusUnits - radiusUnits)) closest = variant;
    }
    return closest;
}

export function spawnBombEffect(buffer: EntityCommandBuffer, world: World, radiusUnits: number, x: number, y: number): void {
    const variant = bombEffectFor(world.resources.get(SwarmConfig).effects.bomb, radiusUnits);
    spawnAnimation(buffer, world, requirePrefab(variant.prefab, `${BOMB_EFFECT_FIELD}[].prefab`), x, y);
}

export class SpriteAnimationSystem extends System {
    private _animations = this.createEntityQuery([SpriteAnimation, Sprite]);

    override priority(): number {
        return SPRITE_ANIMATION_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._animations);
    }

    onUpdate(): void {
        const stepMs = simulationStepMs(this.world);
        const buffer = commandBufferOf(this.world);
        this._animations.stream({write: {animation: SpriteAnimation, sprite: Sprite}}).consumeSpans(({start, end, stores, entities}) => {
            const animations = stores.animation!, sprites = stores.sprite!;
            for (let i = start; i < end; i++) {
                const animation = animations.get(i) as SpriteAnimation;
                animation.elapsedMs += stepMs;
                const frame = Math.floor(animation.elapsedMs / animation.frameDurationMs);
                if (frame >= animation.frames.length) {
                    buffer.destroyEntity(entities[i]);
                    continue;
                }
                const sprite = sprites.get(i) as Sprite;
                const image = animation.frames[frame];
                if (sprite.image !== image) sprite.image = image;
            }
        });
    }
}

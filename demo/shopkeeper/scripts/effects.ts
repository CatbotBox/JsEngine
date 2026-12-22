import {TweenEnd, TweenPosition} from "@jsengine/engine/animation";
import type {Ease} from "@jsengine/engine/animation";
import {commandBufferOf} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {Vec3} from "@jsengine/engine/math";
import {Sprite} from "@jsengine/engine/rendering/2d";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {CONFIG_FILE} from "./configFile";
import {ShopConfig} from "../generated/config";
import type {UnitsOffset} from "../generated/config";

const EFFECT_PREFAB_FIELD = "ShopConfig.effects.prefab";
const WHITE_RGB = 0xFFFFFF;
const NO_DELAY_MS = 0;

export interface FlyingSprite {
    readonly image: SpriteImage | undefined;
    readonly from: UnitsOffset;
    readonly to: UnitsOffset;
    readonly flyMs: number;
    readonly ease: Ease;
    readonly delayMs?: number;
    readonly tint?: number;
}

export function flySprite(world: World, {image, from, to, flyMs, ease, delayMs = NO_DELAY_MS, tint = WHITE_RGB}: FlyingSprite): void {
    const buffer = commandBufferOf(world), prefab = requirePrefab(world.resources.get(ShopConfig).effects.prefab, EFFECT_PREFAB_FIELD, CONFIG_FILE);
    const spawned = world.resources.get(PrefabSpawner).spawn(buffer, prefab), sprite = spawned.rootComponent(Sprite), depthUnits = spawned.rootComponent(LocalPosition).z;
    sprite.image = image;
    sprite.tint = tint;
    TweenPosition.start(buffer, spawned.root, Vec3.alloc(to.x, to.y, depthUnits), flyMs, {
        ease, delayMs, from: Vec3.alloc(from.x, from.y, depthUnits), onComplete: TweenEnd.DestroyEntity,
    });
}

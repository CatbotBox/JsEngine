import {Ease, SpriteAnimator, TweenEnd, TweenPosition} from "@jsengine/engine/animation";
import {commandBufferOf} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {Vec3} from "@jsengine/engine/math";
import {Color} from "@jsengine/engine/rendering";
import {Sprite} from "@jsengine/engine/rendering/2d";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {CONFIG_FILE} from "./configFile";
import {ShopConfig} from "../generated/resources";
import type {UnitsOffset} from "../generated/resources";

const PUFF_PREFAB_FIELD = "ShopConfig.effects.puffs.prefab";
const EFFECT_PREFAB_FIELD = "ShopConfig.effects.prefab";
const WHITE_RGB = Color.hex("#ffffff");
const NO_DELAY_MS = 0;

export const Puff = {
    Dust: "dust",
    Sparkle: "sparkle",
} as const;

export type Puff = typeof Puff[keyof typeof Puff];

export interface FlyingSprite {
    readonly image: SpriteImage | undefined;
    readonly from: UnitsOffset;
    readonly to: UnitsOffset;
    readonly flyMs: number;
    readonly ease: Ease;
    readonly delayMs?: number;
    readonly tint?: Color;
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

export function puffAt(world: World, puff: Puff, {x, y}: UnitsOffset): void {
    const {prefab, dustMs, sparkleMs, riseUnits} = world.resources.get(ShopConfig).effects.puffs, buffer = commandBufferOf(world);
    const spawned = world.resources.get(PrefabSpawner).spawn(buffer, requirePrefab(prefab, PUFF_PREFAB_FIELD, CONFIG_FILE)), depthUnits = spawned.rootComponent(LocalPosition).z;
    spawned.rootComponent(SpriteAnimator).play(puff);
    TweenPosition.start(buffer, spawned.root, Vec3.alloc(x, y - riseUnits, depthUnits), puff === Puff.Dust ? dustMs : sparkleMs, {
        ease: Ease.QuadOut, from: Vec3.alloc(x, y, depthUnits), onComplete: TweenEnd.DestroyEntity,
    });
}

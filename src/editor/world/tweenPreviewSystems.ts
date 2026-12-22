import {
    TWEEN_POSITION_SYSTEMS,
    TWEEN_ROTATION_SYSTEMS,
    TWEEN_SCALE_SYSTEMS,
    TWEEN_SPRITE_OPACITY_SYSTEMS,
    TWEEN_SPRITE_TINT_SYSTEMS,
    TWEEN_UI_IMAGE_OPACITY_SYSTEMS,
    TWEEN_UI_IMAGE_TINT_SYSTEMS,
    TWEEN_UI_OFFSET_SYSTEMS,
    TweenPosition,
    TweenRotation,
    TweenScale,
    TweenSpriteOpacity,
    TweenSpriteTint,
    TweenUiImageOpacity,
    TweenUiImageTint,
    TweenUiOffset,
} from "../../engine/animation";
import type {TweenComponent} from "../../engine/animation";
import type {System, SystemCtor} from "../../engine/core";
import type {ComponentCtor} from "../../engine/core/componentType";

type SystemList = readonly SystemCtor<System>[];

const NO_SYSTEMS: SystemList = [];

export const TWEEN_SYSTEM_LISTS: ReadonlyMap<ComponentCtor<TweenComponent>, SystemList> = new Map<ComponentCtor<TweenComponent>, SystemList>([
    [TweenPosition, TWEEN_POSITION_SYSTEMS],
    [TweenScale, TWEEN_SCALE_SYSTEMS],
    [TweenRotation, TWEEN_ROTATION_SYSTEMS],
    [TweenSpriteTint, TWEEN_SPRITE_TINT_SYSTEMS],
    [TweenSpriteOpacity, TWEEN_SPRITE_OPACITY_SYSTEMS],
    [TweenUiOffset, TWEEN_UI_OFFSET_SYSTEMS],
    [TweenUiImageOpacity, TWEEN_UI_IMAGE_OPACITY_SYSTEMS],
    [TweenUiImageTint, TWEEN_UI_IMAGE_TINT_SYSTEMS],
]);

const TWEEN_SYSTEMS: ReadonlySet<SystemCtor<System>> = new Set([...TWEEN_SYSTEM_LISTS.values()].flat());

export function isTweenSystem(system: System): boolean {
    return TWEEN_SYSTEMS.has(system.constructor as SystemCtor<System>);
}

export function tweenSystemsOf(tweenType: ComponentCtor<TweenComponent>): SystemList {
    return TWEEN_SYSTEM_LISTS.get(tweenType) ?? NO_SYSTEMS;
}

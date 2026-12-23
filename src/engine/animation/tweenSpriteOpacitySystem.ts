import type {System, SystemCtor} from "../core/system";
import {Sprite} from "../rendering/2d/sprite";
import {PresentationTweenSystem} from "./presentationTweenSystem";
import {lerpOpacity} from "./tweenOpacity";
import {TweenSpriteOpacity, TweenSpriteOpacityCurve} from "./tweenSpriteOpacity";
import {TweenSpriteTintSystem} from "./tweenSpriteTintSystem";

export class TweenSpriteOpacitySystem extends PresentationTweenSystem<TweenSpriteOpacity, Sprite> {
    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), TweenSpriteTintSystem];
    }

    public constructor() {
        super({tweenType: TweenSpriteOpacity, tweenName: "TweenSpriteOpacity", curveType: TweenSpriteOpacityCurve, curveName: "TweenSpriteOpacityCurve"}, Sprite);
    }

    protected override startFromCurrent(tween: TweenSpriteOpacity, sprite: Sprite): void {
        tween.from = sprite.opacity;
    }

    protected override writeAt(tween: TweenSpriteOpacity, sprite: Sprite, t: number): void {
        sprite.opacity = lerpOpacity(tween.from, tween.to, t);
    }
}

export const TWEEN_SPRITE_OPACITY_SYSTEMS: readonly SystemCtor<System>[] = [TweenSpriteOpacitySystem];

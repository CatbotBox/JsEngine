import type {System, SystemCtor} from "../core/system";
import {Sprite} from "../rendering/2d/sprite";
import {PresentationTweenSystem} from "./presentationTweenSystem";
import {lerpPackedRgb} from "./tweenRgb";
import {TweenSpriteTint, TweenSpriteTintCurve} from "./tweenSpriteTint";

export class TweenSpriteTintSystem extends PresentationTweenSystem<TweenSpriteTint, Sprite> {
    public constructor() {
        super({tweenType: TweenSpriteTint, tweenName: "TweenSpriteTint", curveType: TweenSpriteTintCurve, curveName: "TweenSpriteTintCurve"}, Sprite);
    }

    protected override startFromCurrent(tween: TweenSpriteTint, sprite: Sprite): void {
        tween.from = sprite.tint;
    }

    protected override writeAt(tween: TweenSpriteTint, sprite: Sprite, t: number): void {
        sprite.tint = lerpPackedRgb(tween.from, tween.to, t);
    }
}

export const TWEEN_SPRITE_TINT_SYSTEMS: readonly SystemCtor<System>[] = [TweenSpriteTintSystem];

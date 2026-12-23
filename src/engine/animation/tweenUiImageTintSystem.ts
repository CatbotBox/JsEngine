import type {System, SystemCtor} from "../core/system";
import {UiImage} from "../ui/node/uiImage";
import {PresentationTweenSystem} from "./presentationTweenSystem";
import {lerpPackedRgb} from "./tweenRgb";
import {TweenUiImageOpacitySystem} from "./tweenUiImageOpacitySystem";
import {TweenUiImageTint, TweenUiImageTintCurve} from "./tweenUiImageTint";

export class TweenUiImageTintSystem extends PresentationTweenSystem<TweenUiImageTint, UiImage> {
    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), TweenUiImageOpacitySystem];
    }

    public constructor() {
        super({tweenType: TweenUiImageTint, tweenName: "TweenUiImageTint", curveType: TweenUiImageTintCurve, curveName: "TweenUiImageTintCurve"}, UiImage);
    }

    protected override startFromCurrent(tween: TweenUiImageTint, image: UiImage): void {
        tween.from = image.tint;
    }

    protected override writeAt(tween: TweenUiImageTint, image: UiImage, t: number): void {
        image.tint = lerpPackedRgb(tween.from, tween.to, t);
    }
}

export const TWEEN_UI_IMAGE_TINT_SYSTEMS: readonly SystemCtor<System>[] = [TweenUiImageTintSystem];

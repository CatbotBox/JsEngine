import type {System, SystemCtor} from "../core/system";
import {UiImage} from "../ui/node/uiImage";
import {PresentationTweenSystem} from "./presentationTweenSystem";
import {lerpOpacity} from "./tweenOpacity";
import {TweenUiImageOpacity, TweenUiImageOpacityCurve} from "./tweenUiImageOpacity";

export class TweenUiImageOpacitySystem extends PresentationTweenSystem<TweenUiImageOpacity, UiImage> {
    public constructor() {
        super({tweenType: TweenUiImageOpacity, tweenName: "TweenUiImageOpacity", curveType: TweenUiImageOpacityCurve, curveName: "TweenUiImageOpacityCurve"}, UiImage);
    }

    protected override startFromCurrent(tween: TweenUiImageOpacity, image: UiImage): void {
        tween.from = image.opacity;
    }

    protected override writeAt(tween: TweenUiImageOpacity, image: UiImage, t: number): void {
        image.opacity = lerpOpacity(tween.from, tween.to, t);
    }
}

export const TWEEN_UI_IMAGE_OPACITY_SYSTEMS: readonly SystemCtor<System>[] = [TweenUiImageOpacitySystem];

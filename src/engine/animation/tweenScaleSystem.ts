import type {System, SystemCtor} from "../core/system";
import {LocalScale} from "../translation/localScale";
import {TransformTweenSystem} from "./transformTweenSystem";
import type {TransformTweenSpan} from "./transformTweenSystem";
import {TweenScale, TweenScaleCurve} from "./tweenScale";
import {advanceVec3TweenSpan} from "./tweenVec3Span";

export class TweenScaleSystem extends TransformTweenSystem<TweenScale, LocalScale> {
    public constructor() {
        super({tweenType: TweenScale, tweenName: "TweenScale", curveType: TweenScaleCurve, curveName: "TweenScaleCurve"}, LocalScale);
    }

    protected override advanceSpan(span: TransformTweenSpan): boolean {
        return advanceVec3TweenSpan(span, this.updateStepMs, LocalScale.f32Width, this.bufferOrUndefined!, this.kind, this.world);
    }
}

export const TWEEN_SCALE_SYSTEMS: readonly SystemCtor<System>[] = [TweenScaleSystem];

import type {System, SystemCtor} from "../core/system";
import {MotionSystem} from "../motion/motionSystem";
import {LocalPosition} from "../translation/localPosition";
import {TransformTweenSystem} from "./transformTweenSystem";
import type {TransformTweenSpan} from "./transformTweenSystem";
import {TweenPosition, TweenPositionCurve} from "./tweenPosition";
import {advanceVec3TweenSpan} from "./tweenVec3Span";

export class TweenPositionSystem extends TransformTweenSystem<TweenPosition, LocalPosition> {
    public constructor() {
        super({tweenType: TweenPosition, tweenName: "TweenPosition", curveType: TweenPositionCurve, curveName: "TweenPositionCurve"}, LocalPosition);
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [MotionSystem];
    }

    protected override advanceSpan(span: TransformTweenSpan): boolean {
        return advanceVec3TweenSpan(span, this.updateStepMs, LocalPosition.f32Width, this.bufferOrUndefined!, this.kind, this.world);
    }
}

export const TWEEN_POSITION_SYSTEMS: readonly SystemCtor<System>[] = [TweenPositionSystem];

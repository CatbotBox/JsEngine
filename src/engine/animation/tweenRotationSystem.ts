import type {System, SystemCtor} from "../core/system";
import {asFloat32Array} from "../math/types/vec";
import {AngularMotionSystem} from "../motion/angularMotionSystem";
import {LocalRotation} from "../translation/localRotation";
import {TransformTweenSystem} from "./transformTweenSystem";
import type {TransformTweenSpan} from "./transformTweenSystem";
import {advanceTween, easedTweenProgress, endTweenIfComplete} from "./tweenClock";
import type {TweenCurveComponent} from "./tweenCurveComponent";
import {TweenRotation, TweenRotationCurve} from "./tweenRotation";
import {slerpQuaternionAt} from "./tweenSlerp";

const X = 0;
const Y = 1;
const Z = 2;
const W = 3;

export class TweenRotationSystem extends TransformTweenSystem<TweenRotation, LocalRotation> {
    public constructor() {
        super({tweenType: TweenRotation, tweenName: "TweenRotation", curveType: TweenRotationCurve, curveName: "TweenRotationCurve"}, LocalRotation);
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [AngularMotionSystem];
    }

    protected override advanceSpan(span: TransformTweenSpan): boolean {
        const targets = span.cols.target!, tweens = span.stores.tween!, curves = span.stores.curve, entities = span.entities;
        const stepMs = this.updateStepMs, buffer = this.bufferOrUndefined!, stride = LocalRotation.f32Width, kind = this.kind, world = this.world;
        let wrote = false;
        for (let i = span.start; i < span.end; i++) {
            const tween = tweens.get(i) as TweenRotation;
            if (!advanceTween(tween, stepMs)) continue;
            wrote = true;
            const offset = i * stride;
            if (tween.fromCurrent) {
                const from = asFloat32Array(tween.from);
                from[X] = targets[offset + X];
                from[Y] = targets[offset + Y];
                from[Z] = targets[offset + Z];
                from[W] = targets[offset + W];
                tween.fromCurrent = false;
            }
            const curve = curves === undefined ? undefined : curves.get(i) as TweenCurveComponent;
            slerpQuaternionAt(targets, offset, tween.from, tween.to, easedTweenProgress(tween, curve, kind, world, entities[i]));
            endTweenIfComplete(tween, curve, entities[i], kind, buffer);
        }
        return wrote;
    }
}

export const TWEEN_ROTATION_SYSTEMS: readonly SystemCtor<System>[] = [TweenRotationSystem];

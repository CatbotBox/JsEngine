import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import type {EntityCommandBuffer} from "../core/entityCommandBuffer";
import {Unchanged} from "../core/entityQueryStream";
import type {ColumnSpan} from "../core/entityQueryStream";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {asFloat32Array} from "../math/types/vec";
import {LocalRotation} from "../translation/localRotation";
import {advanceTween, easedTweenProgress, endTweenIfComplete} from "./tweenClock";
import type {TweenKind} from "./tweenClock";
import type {TweenCurve} from "./tweenCurve";
import {TweenRotation} from "./tweenRotation";
import {TweenRotationCurve} from "./tweenRotationCurve";
import {slerpQuaternionAt} from "./tweenSlerp";
import {AngularMotionSystem} from "../motion/angularMotionSystem";
import {LifetimeSystem} from "../motion/lifetimeSystem";

const NO_STEP_MS = 0;
const X = 0;
const Y = 1;
const Z = 2;
const W = 3;

type RotationTweenSpan = ColumnSpan<"tween" | "target" | "curve">;

export class TweenRotationSystem extends System {
    private readonly tweens = this.createEntityQuery([TweenRotation, LocalRotation]);
    private readonly kind: TweenKind<TweenRotation> = {tweenType: TweenRotation, tweenName: "TweenRotation", curveType: TweenRotationCurve, curveName: "TweenRotationCurve"};
    private updateStepMs = NO_STEP_MS;
    private bufferOrUndefined: EntityCommandBuffer | undefined;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [AngularMotionSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [LifetimeSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this.tweens);
    }

    protected stepMs(): number {
        return this.world.time.deltaTimeMs;
    }

    onUpdate(): void {
        this.updateStepMs = this.stepMs();
        this.bufferOrUndefined = this.world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
        this.tweens.stream({write: {tween: TweenRotation, target: LocalRotation}, optional: {curve: TweenRotationCurve}}).consumeSpans(this.advance);
    }

    private readonly advance = (span: RotationTweenSpan): typeof Unchanged | undefined => {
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
            const curve = curves === undefined ? undefined : curves.get(i) as TweenCurve;
            slerpQuaternionAt(targets, offset, tween.from, tween.to, easedTweenProgress(tween, curve, kind, world, entities[i]));
            endTweenIfComplete(tween, curve, entities[i], kind, buffer);
        }
        return wrote ? undefined : Unchanged;
    };
}

export const TWEEN_ROTATION_SYSTEMS: readonly SystemCtor<System>[] = [TweenRotationSystem];

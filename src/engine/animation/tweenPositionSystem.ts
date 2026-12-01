import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import type {EntityCommandBuffer} from "../core/entityCommandBuffer";
import {Unchanged} from "../core/entityQueryStream";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {LocalPosition} from "../translation/localPosition";
import type {TweenKind} from "./tweenClock";
import {TweenPosition} from "./tweenPosition";
import {TweenPositionCurve} from "./tweenPositionCurve";
import {advanceVec3TweenSpan} from "./tweenVec3Span";
import type {Vec3TweenSpan} from "./tweenVec3Span";
import {LifetimeSystem} from "../motion/lifetimeSystem";
import {MotionSystem} from "../motion/motionSystem";

const NO_STEP_MS = 0;

export class TweenPositionSystem extends System {
    private readonly tweens = this.createEntityQuery([TweenPosition, LocalPosition]);
    private readonly kind: TweenKind<TweenPosition> = {tweenType: TweenPosition, tweenName: "TweenPosition", curveType: TweenPositionCurve, curveName: "TweenPositionCurve"};
    private updateStepMs = NO_STEP_MS;
    private bufferOrUndefined: EntityCommandBuffer | undefined;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [MotionSystem];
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
        this.tweens.stream({write: {tween: TweenPosition, target: LocalPosition}, optional: {curve: TweenPositionCurve}}).consumeSpans(this.advance);
    }

    private readonly advance = (span: Vec3TweenSpan): typeof Unchanged | undefined =>
        advanceVec3TweenSpan(span, this.updateStepMs, LocalPosition.f32Width, this.bufferOrUndefined!, this.kind, this.world) ? undefined : Unchanged;
}

export const TWEEN_POSITION_SYSTEMS: readonly SystemCtor<System>[] = [TweenPositionSystem];

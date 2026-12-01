import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import type {EntityCommandBuffer} from "../core/entityCommandBuffer";
import {Unchanged} from "../core/entityQueryStream";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {LocalScale} from "../translation/localScale";
import type {TweenKind} from "./tweenClock";
import {TweenScale} from "./tweenScale";
import {TweenScaleCurve} from "./tweenScaleCurve";
import {advanceVec3TweenSpan} from "./tweenVec3Span";
import type {Vec3TweenSpan} from "./tweenVec3Span";
import {LifetimeSystem} from "../motion/lifetimeSystem";

const NO_STEP_MS = 0;

export class TweenScaleSystem extends System {
    private readonly tweens = this.createEntityQuery([TweenScale, LocalScale]);
    private readonly kind: TweenKind<TweenScale> = {tweenType: TweenScale, tweenName: "TweenScale", curveType: TweenScaleCurve, curveName: "TweenScaleCurve"};
    private updateStepMs = NO_STEP_MS;
    private bufferOrUndefined: EntityCommandBuffer | undefined;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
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
        this.tweens.stream({write: {tween: TweenScale, target: LocalScale}, optional: {curve: TweenScaleCurve}}).consumeSpans(this.advance);
    }

    private readonly advance = (span: Vec3TweenSpan): typeof Unchanged | undefined =>
        advanceVec3TweenSpan(span, this.updateStepMs, LocalScale.f32Width, this.bufferOrUndefined!, this.kind, this.world) ? undefined : Unchanged;
}

export const TWEEN_SCALE_SYSTEMS: readonly SystemCtor<System>[] = [TweenScaleSystem];

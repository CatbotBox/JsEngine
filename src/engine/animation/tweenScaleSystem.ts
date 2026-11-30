import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import type {EntityCommandBuffer} from "../core/entityCommandBuffer";
import {Unchanged} from "../core/entityQueryStream";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {LocalScale} from "../translation/localScale";
import {TweenScale} from "./tweenScale";
import {TWEEN_PRIORITY} from "./tweenPriority";
import {advanceVec3TweenSpan} from "./tweenVec3Span";
import type {Vec3TweenSpan} from "./tweenVec3Span";

const NO_STEP_MS = 0;

export class TweenScaleSystem extends System {
    private readonly tweens = this.createEntityQuery([TweenScale, LocalScale]);
    private updateStepMs = NO_STEP_MS;
    private bufferOrUndefined: EntityCommandBuffer | undefined;

    override priority(): number {
        return TWEEN_PRIORITY;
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
        this.tweens.stream({write: {tween: TweenScale, target: LocalScale}}).consumeSpans(this.advance);
    }

    private readonly advance = (span: Vec3TweenSpan): typeof Unchanged | undefined =>
        advanceVec3TweenSpan(span, this.updateStepMs, LocalScale.f32Width, this.bufferOrUndefined!, TweenScale) ? undefined : Unchanged;
}

export const TWEEN_SCALE_SYSTEMS: readonly SystemCtor<System>[] = [TweenScaleSystem];

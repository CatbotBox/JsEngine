import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import type {EntityCommandBuffer} from "../core/entityCommandBuffer";
import {Unchanged} from "../core/entityQueryStream";
import type {ColumnSpan} from "../core/entityQueryStream";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {asFloat32Array} from "../math/types/vec";
import {LocalRotation} from "../translation/localRotation";
import {advanceTween, easedTweenProgress, endTweenIfComplete} from "./tweenClock";
import {TWEEN_PRIORITY} from "./tweenPriority";
import {TweenRotation} from "./tweenRotation";
import {slerpQuaternionAt} from "./tweenSlerp";

const NO_STEP_MS = 0;
const X = 0;
const Y = 1;
const Z = 2;
const W = 3;

type RotationTweenSpan = ColumnSpan<"tween" | "target">;

export class TweenRotationSystem extends System {
    private readonly tweens = this.createEntityQuery([TweenRotation, LocalRotation]);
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
        this.tweens.stream({write: {tween: TweenRotation, target: LocalRotation}}).consumeSpans(this.advance);
    }

    private readonly advance = (span: RotationTweenSpan): typeof Unchanged | undefined => {
        const targets = span.cols.target!, tweens = span.stores.tween!, entities = span.entities;
        const stepMs = this.updateStepMs, buffer = this.bufferOrUndefined!, stride = LocalRotation.f32Width;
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
            slerpQuaternionAt(targets, offset, tween.from, tween.to, easedTweenProgress(tween));
            endTweenIfComplete(tween, entities[i], TweenRotation, buffer);
        }
        return wrote ? undefined : Unchanged;
    };
}

export const TWEEN_ROTATION_SYSTEMS: readonly SystemCtor<System>[] = [TweenRotationSystem];

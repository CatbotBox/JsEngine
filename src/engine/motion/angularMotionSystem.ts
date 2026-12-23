import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import type {Entity} from "../core/entity";
import type {Unchanged} from "../core/entityQueryStream";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {entityLabel} from "../core/entityLabel";
import {LocalRotation} from "../translation/localRotation";
import {AngularVelocity} from "./angularVelocity";
import {ExternallyMoved, MovedOutsidePhysics} from "./externallyMoved";
import {SPIN_STREAM, spinSpan} from "./motionSpans";
import type {SpinSpan} from "./motionSpans";
import {MotionStep} from "./motionStep";
import {MotionSystem} from "./motionSystem";
import {HALF} from "../math/units";

const NO_STEP_SECONDS = 0;

export class AngularMotionSystem extends System {
    private readonly spinning = this.createEntityQuery([AngularVelocity, LocalRotation], [ExternallyMoved, MovedOutsidePhysics]);
    private stepOrUndefined: MotionStep | undefined;
    private halfStepSeconds = NO_STEP_SECONDS;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [MotionSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this.spinning);
    }

    onUpdate(): void {
        const world = this.world, step = world.resources.tryGet(MotionStep);
        if (step !== undefined && step.tick !== world.time.tickCount) return;
        this.stepOrUndefined = step;
        this.halfStepSeconds = HALF * (step?.stepSeconds ?? NO_STEP_SECONDS);
        this.spinning.stream(SPIN_STREAM).consumeSpans(this.spin);
    }

    private readonly spin = (span: SpinSpan): typeof Unchanged | undefined => {
        if (this.stepOrUndefined === undefined) this.throwMissingMotion(span.entities[span.start]);
        return spinSpan(span, this.halfStepSeconds);
    };

    private throwMissingMotion(entity: Entity): never {
        throw new Error(`${entityLabel(this.world, entity)} has AngularVelocity but no motion system to turn it: add "MotionSystem" to systems.include in jsengine.project.json (or create it or a subclass of it), or remove AngularVelocity`);
    }
}

export const ANGULAR_MOTION_SYSTEMS: readonly SystemCtor<System>[] = [AngularMotionSystem];

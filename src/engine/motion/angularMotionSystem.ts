import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import type {Entity} from "../core/entity";
import {Unchanged} from "../core/entityQueryStream";
import type {ColumnSpan} from "../core/entityQueryStream";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {entityLabel} from "../core/entityLabel";
import {LocalRotation} from "../translation/localRotation";
import {AngularVelocity} from "./angularVelocity";
import {ExternallyMoved, MovedOutsidePhysics} from "./externallyMoved";
import {MotionStep} from "./motionStep";
import {turnRotationAt} from "./turnRotation";
import {MotionSystem} from "./motionSystem";
import {HALF} from "../math/units";

const NO_STEP_SECONDS = 0;
const NO_TURN_RADIANS = 0;

type SpinSpan = ColumnSpan<"angular" | "rotation">;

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
        this.spinning.stream({read: {angular: AngularVelocity}, write: {rotation: LocalRotation}}).consumeSpans(this.spin);
    }

    private readonly spin = (span: SpinSpan): typeof Unchanged | undefined => {
        if (this.stepOrUndefined === undefined) this.throwMissingMotion(span.entities[span.start]);
        const rotations = span.cols.rotation!, angulars = span.stores.angular!, halfStep = this.halfStepSeconds, stride = LocalRotation.f32Width;
        let turned = false;
        for (let i = span.start; i < span.end; i++) {
            const angular = angulars.get(i) as AngularVelocity;
            const wx = angular.xRadiansPerSecond * halfStep, wy = angular.yRadiansPerSecond * halfStep, wz = angular.zRadiansPerSecond * halfStep;
            if (wx === NO_TURN_RADIANS && wy === NO_TURN_RADIANS && wz === NO_TURN_RADIANS) continue;
            turned = true;
            turnRotationAt(rotations, i * stride, wx, wy, wz);
        }
        return turned ? undefined : Unchanged;
    };

    private throwMissingMotion(entity: Entity): never {
        throw new Error(`${entityLabel(this.world, entity)} has AngularVelocity but no motion system to turn it: add "MotionSystem" to systems.include in jsengine.project.json (or create it or a subclass of it), or remove AngularVelocity`);
    }
}

export const ANGULAR_MOTION_SYSTEMS: readonly SystemCtor<System>[] = [AngularMotionSystem];

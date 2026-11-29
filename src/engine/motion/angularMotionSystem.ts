import type {Entity} from "../core/entity";
import {Unchanged} from "../core/entityQueryStream";
import type {ColumnSpan} from "../core/entityQueryStream";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {entityLabel} from "../core/entityLabel";
import {LocalRotation} from "../translation/localRotation";
import {AngularVelocity} from "./angularVelocity";
import {MotionStep} from "./motionStep";

export const ANGULAR_MOTION_PRIORITY = -29;

const HALF = 0.5;
const NO_STEP_SECONDS = 0;
const NO_TURN_RADIANS = 0;
const ROTATION_X = 0;
const ROTATION_Y = 1;
const ROTATION_Z = 2;
const ROTATION_W = 3;

type SpinSpan = ColumnSpan<"angular" | "rotation">;

export class AngularMotionSystem extends System {
    private readonly spinning = this.createEntityQuery([AngularVelocity, LocalRotation]);
    private stepOrUndefined: MotionStep | undefined;
    private halfStepSeconds = NO_STEP_SECONDS;

    override priority(): number {
        return ANGULAR_MOTION_PRIORITY;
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
            const r = i * stride;
            const qx = rotations[r + ROTATION_X], qy = rotations[r + ROTATION_Y], qz = rotations[r + ROTATION_Z], qw = rotations[r + ROTATION_W];
            const x = qx + wx * qw + wy * qz - wz * qy;
            const y = qy - wx * qz + wy * qw + wz * qx;
            const z = qz + wx * qy - wy * qx + wz * qw;
            const w = qw - wx * qx - wy * qy - wz * qz;
            const length = Math.sqrt(x * x + y * y + z * z + w * w);
            rotations[r + ROTATION_X] = x / length;
            rotations[r + ROTATION_Y] = y / length;
            rotations[r + ROTATION_Z] = z / length;
            rotations[r + ROTATION_W] = w / length;
        }
        return turned ? undefined : Unchanged;
    };

    private throwMissingMotion(entity: Entity): never {
        throw new Error(`${entityLabel(this.world, entity)} has AngularVelocity but no motion system to turn it: create a MotionSystem (or a subclass of it, which the generator lists), or remove AngularVelocity`);
    }
}

export const ANGULAR_MOTION_SYSTEMS: readonly SystemCtor<System>[] = [AngularMotionSystem];

import {Unchanged} from "../core/entityQueryStream";
import type {ColumnSpan} from "../core/entityQueryStream";
import {NetworkRoles} from "../core/networkRoles";
import {System} from "../core/system";
import {AngularVelocity} from "../motion/angularVelocity";
import {turnRotationAt} from "../motion/turnRotation";
import {Velocity} from "../motion/velocity";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {PREDICTED_MOTION_PRIORITY} from "./networkPriorities";
import {PredictedGhost} from "./predictedGhost";
import {PredictedSimulationGroup} from "./predictedSimulationGroup";

const MS_PER_SECOND = 1000;
const HALF = 0.5;
const NO_STEP_SECONDS = 0;
const STILL_UNITS_PER_SECOND = 0;
const NO_TURN_RADIANS = 0;
const POSITION_STRIDE = LocalPosition.f32Width;
const ROTATION_STRIDE = LocalRotation.f32Width;
const POSITION_X = 0;
const POSITION_Y = 1;
const POSITION_Z = 2;
const MOVE_SPANS = {read: {velocity: Velocity}, write: {position: LocalPosition}};
const SPIN_SPANS = {read: {angular: AngularVelocity}, write: {rotation: LocalRotation}};

type MoveSpan = ColumnSpan<"velocity" | "position">;
type SpinSpan = ColumnSpan<"angular" | "rotation">;

export class PredictedMotionSystem extends System {
    private readonly moving = this.createEntityQuery([PredictedGhost, Velocity, LocalPosition]);
    private readonly spinning = this.createEntityQuery([PredictedGhost, AngularVelocity, LocalRotation]);
    private stepSeconds = NO_STEP_SECONDS;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return PredictedSimulationGroup;
    }

    public override priority(): number {
        return PREDICTED_MOTION_PRIORITY;
    }

    protected override onCreate(): void {
        this.requireAnyForUpdate(this.moving);
        this.requireAnyForUpdate(this.spinning);
    }

    protected stepMs(): number {
        return this.world.time.deltaTimeMs;
    }

    public onUpdate(): void {
        this.stepSeconds = this.stepMs() / MS_PER_SECOND;
        this.moving.stream(MOVE_SPANS).consumeSpans(this.move);
        this.spinning.stream(SPIN_SPANS).consumeSpans(this.spin);
    }

    private readonly move = (span: MoveSpan): typeof Unchanged | undefined => {
        const positions = span.cols.position!, velocities = span.stores.velocity!, stepSeconds = this.stepSeconds;
        let moved = false;
        for (let i = span.start; i < span.end; i++) {
            const velocity = velocities.get(i) as Velocity;
            const x = velocity.xUnitsPerSecond, y = velocity.yUnitsPerSecond, z = velocity.zUnitsPerSecond;
            if (x === STILL_UNITS_PER_SECOND && y === STILL_UNITS_PER_SECOND && z === STILL_UNITS_PER_SECOND) continue;
            moved = true;
            const p = i * POSITION_STRIDE;
            positions[p + POSITION_X] += x * stepSeconds;
            positions[p + POSITION_Y] += y * stepSeconds;
            positions[p + POSITION_Z] += z * stepSeconds;
        }
        return moved ? undefined : Unchanged;
    };

    private readonly spin = (span: SpinSpan): typeof Unchanged | undefined => {
        const rotations = span.cols.rotation!, angulars = span.stores.angular!, halfStep = HALF * this.stepSeconds;
        let turned = false;
        for (let i = span.start; i < span.end; i++) {
            const angular = angulars.get(i) as AngularVelocity;
            const wx = angular.xRadiansPerSecond * halfStep, wy = angular.yRadiansPerSecond * halfStep, wz = angular.zRadiansPerSecond * halfStep;
            if (wx === NO_TURN_RADIANS && wy === NO_TURN_RADIANS && wz === NO_TURN_RADIANS) continue;
            turned = true;
            turnRotationAt(rotations, i * ROTATION_STRIDE, wx, wy, wz);
        }
        return turned ? undefined : Unchanged;
    };
}

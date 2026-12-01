import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {Unchanged} from "../core/entityQueryStream";
import type {ColumnSpan} from "../core/entityQueryStream";
import {System} from "../core/system";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {AngularVelocity} from "./angularVelocity";
import {ExternallyMoved, MovedOutsidePhysics} from "./externallyMoved";
import {MotionStep} from "./motionStep";
import {Velocity} from "./velocity";

export const MOTION_PRIORITY = -30;

const MS_PER_SECOND = 1000;
const NO_STEP_SECONDS = 0;
const STILL_UNITS_PER_SECOND = 0;
const POSITION_STRIDE = LocalPosition.f32Width;
const POSITION_X = 0;
const POSITION_Y = 1;
const POSITION_Z = 2;
const MOVE_STREAM = {read: {velocity: Velocity}, write: {position: LocalPosition}};

type MoveSpan = ColumnSpan<"velocity" | "position">;

export class MotionSystem extends System {
    private _moving = this.createEntityQuery([Velocity, LocalPosition]);
    private _spinning = this.createEntityQuery([AngularVelocity, LocalRotation]);
    private _moved = this.createEntityQuery([Velocity, LocalPosition], [ExternallyMoved, MovedOutsidePhysics]);
    private stepSeconds = NO_STEP_SECONDS;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override priority(): number {
        return MOTION_PRIORITY;
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._moving);
        this.requireAnyForUpdate(this._spinning);
        this.world.resources.getOrCreate(MotionStep);
    }

    protected stepMs(): number {
        return this.world.time.deltaTimeMs;
    }

    onUpdate(): void {
        const stepSeconds = this.stepMs() / MS_PER_SECOND;
        const step = this.world.resources.getOrCreate(MotionStep);
        step.stepSeconds = stepSeconds;
        step.tick = this.world.time.tickCount;
        this.stepSeconds = stepSeconds;
        this._moved.stream(MOVE_STREAM).consumeSpans(this.move);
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
}

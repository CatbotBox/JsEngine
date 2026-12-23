import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import type {Unchanged} from "../core/entityQueryStream";
import {System} from "../core/system";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {AngularVelocity} from "./angularVelocity";
import {ExternallyMoved, MovedOutsidePhysics} from "./externallyMoved";
import {MOVE_STREAM, moveSpan} from "./motionSpans";
import type {MoveSpan} from "./motionSpans";
import {MotionStep} from "./motionStep";
import {Velocity} from "./velocity";
import {MS_PER_SECOND} from "../math/units";

const NO_STEP_SECONDS = 0;

export class MotionSystem extends System {
    private _moving = this.createEntityQuery([Velocity, LocalPosition]);
    private _spinning = this.createEntityQuery([AngularVelocity, LocalRotation]);
    private _moved = this.createEntityQuery([Velocity, LocalPosition], [ExternallyMoved, MovedOutsidePhysics]);
    private stepSeconds = NO_STEP_SECONDS;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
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

    private readonly move = (span: MoveSpan): typeof Unchanged | undefined => moveSpan(span, this.stepSeconds);
}

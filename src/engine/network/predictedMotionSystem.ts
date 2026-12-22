import type {Unchanged} from "../core/entityQueryStream";
import {NetworkRoles} from "../core/networkRoles";
import {System} from "../core/system";
import {AngularVelocity} from "../motion/angularVelocity";
import {MovedByGameCode} from "../motion/externallyMoved";
import {MOVE_STREAM, moveSpan, SPIN_STREAM, spinSpan} from "../motion/motionSpans";
import type {MoveSpan, SpinSpan} from "../motion/motionSpans";
import {Velocity} from "../motion/velocity";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {PredictedGhost} from "./predictedGhost";
import {PredictedSimulationGroup} from "./predictedSimulationGroup";
import {HALF, MS_PER_SECOND} from "../math/units";

const NO_STEP_SECONDS = 0;

export class PredictedMotionSystem extends System {
    private readonly moving = this.createEntityQuery([PredictedGhost, Velocity, LocalPosition], [MovedByGameCode]);
    private readonly spinning = this.createEntityQuery([PredictedGhost, AngularVelocity, LocalRotation], [MovedByGameCode]);
    private stepSeconds = NO_STEP_SECONDS;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return PredictedSimulationGroup;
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
        this.moving.stream(MOVE_STREAM).consumeSpans(this.move);
        this.spinning.stream(SPIN_STREAM).consumeSpans(this.spin);
    }

    private readonly move = (span: MoveSpan): typeof Unchanged | undefined => moveSpan(span, this.stepSeconds);

    private readonly spin = (span: SpinSpan): typeof Unchanged | undefined => spinSpan(span, HALF * this.stepSeconds);
}

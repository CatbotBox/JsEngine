import type {Entity} from "../core/entity";
import {Unchanged} from "../core/entityQueryStream";
import type {ColumnSpan} from "../core/entityQueryStream";
import {System} from "../core/system";
import {AngularVelocity} from "../motion/angularVelocity";
import {MovedOutsidePhysics} from "../motion/externallyMoved";
import {MotionStep} from "../motion/motionStep";
import {turnRotationAt} from "../motion/turnRotation";
import {Velocity} from "../motion/velocity";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {BodiesMoved} from "./bodiesMoved";
import {BodyMotionType} from "./bodyMotionType";
import {ContactSolverSystem} from "./contactSolverSystem";
import {throwMissingMotionStep} from "./missingMotionStep";
import {NO_SLOT} from "./ownerSlots";
import {PhysicsBody} from "./physicsBody";
import {PhysicsSystemGroup} from "./physicsSystemGroup";
import type {ContactSolver} from "./solver/contactSolver";
import {TranslationAfterPhysicsSystem} from "./translationAfterPhysicsSystem";
import {VelocityIntegrationSystem} from "./velocityIntegrationSystem";
import type {SystemCtor} from "../core/system";
import {HALF} from "../math/units";

const NO_STEP_SECONDS = 0;
const STILL = 0;
const POSITION_FLOATS = 3;
const ROTATION_FLOATS = 4;
const POSITION_X = 0;
const POSITION_Y = 1;
const POSITION_Z = 2;
const BODY_STREAM = {read: {body: PhysicsBody}};
const MOVE_STREAM = {read: {body: PhysicsBody, velocity: Velocity}, write: {position: LocalPosition}};
const TURN_STREAM = {read: {body: PhysicsBody, angular: AngularVelocity}, write: {rotation: LocalRotation}};

type BodySpan = ColumnSpan<"body">;
type MoveSpan = ColumnSpan<"body" | "velocity" | "position">;
type TurnSpan = ColumnSpan<"body" | "angular" | "rotation">;

export class PositionIntegrationSystem extends System {
    private readonly moving = this.createEntityQuery([PhysicsBody, Velocity, LocalPosition], [MovedOutsidePhysics]);
    private readonly turning = this.createEntityQuery([PhysicsBody, AngularVelocity, LocalRotation], [MovedOutsidePhysics]);
    private readonly bodiesMoved = new BodiesMoved();
    private stepSeconds = NO_STEP_SECONDS;
    private halfStepSeconds = NO_STEP_SECONDS;
    private movedAny = false;
    private solverOrUndefined: ContactSolver | undefined;

    override systemGroup() {
        return PhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ContactSolverSystem, VelocityIntegrationSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this.moving);
        this.requireAnyForUpdate(this.turning);
        this.world.ensureSystemExists(TranslationAfterPhysicsSystem);
    }

    onUpdate(): void {
        const world = this.world, step = world.resources.tryGet(MotionStep);
        if (step === undefined) {
            this.moving.stream(BODY_STREAM).consumeSpans(this.throwIfDynamic);
            return;
        }
        if (step.tick !== world.time.tickCount) return;
        const solverSystem = world.tryGetSystem(ContactSolverSystem);
        this.solverOrUndefined = solverSystem !== undefined && solverSystem.solvedThisTick() ? solverSystem.solver : undefined;
        this.stepSeconds = step.stepSeconds;
        this.halfStepSeconds = HALF * step.stepSeconds;
        this.movedAny = false;
        this.moving.stream(MOVE_STREAM).consumeSpans(this.move);
        this.turning.stream(TURN_STREAM).consumeSpans(this.turn);
        if (this.movedAny) world.resources.insert(this.bodiesMoved);
    }

    private readonly throwIfDynamic = (span: BodySpan): void => {
        const bodies = span.stores.body!;
        for (let i = span.start; i < span.end; i++) {
            if ((bodies.get(i) as PhysicsBody).motionType === BodyMotionType.Dynamic) throwMissingMotionStep(this.world, span.entities[i]);
        }
    };

    private steppedSlotOf(entity: Entity): number {
        return this.solverOrUndefined === undefined ? NO_SLOT : this.solverOrUndefined.steppedSlotOf(entity);
    }

    private readonly move = (span: MoveSpan): typeof Unchanged | undefined => {
        const bodies = span.stores.body!, velocities = span.stores.velocity!, positions = span.cols.position!, stepSeconds = this.stepSeconds;
        let moved = false;
        for (let i = span.start; i < span.end; i++) {
            const p = i * POSITION_FLOATS, slot = this.steppedSlotOf(span.entities[i]);
            if (slot !== NO_SLOT) {
                const solver = this.solverOrUndefined!, table = solver.bodies;
                if (solver.deltas.moveAt(slot, table.originArmX[slot], table.originArmY[slot], table.originArmZ[slot], positions, p)) moved = true;
                continue;
            }
            const velocity = velocities.get(i) as Velocity;
            const x = velocity.xUnitsPerSecond, y = velocity.yUnitsPerSecond, z = velocity.zUnitsPerSecond;
            if (x === STILL && y === STILL && z === STILL) continue;
            if ((bodies.get(i) as PhysicsBody).motionType === BodyMotionType.Static) continue;
            moved = true;
            positions[p + POSITION_X] += x * stepSeconds;
            positions[p + POSITION_Y] += y * stepSeconds;
            positions[p + POSITION_Z] += z * stepSeconds;
        }
        if (!moved) return Unchanged;
        this.movedAny = true;
        return undefined;
    };

    private readonly turn = (span: TurnSpan): typeof Unchanged | undefined => {
        const bodies = span.stores.body!, angulars = span.stores.angular!, rotations = span.cols.rotation!, halfStep = this.halfStepSeconds;
        let turned = false;
        for (let i = span.start; i < span.end; i++) {
            const r = i * ROTATION_FLOATS, slot = this.steppedSlotOf(span.entities[i]);
            if (slot !== NO_SLOT) {
                if (this.solverOrUndefined!.deltas.turnAt(slot, rotations, r)) turned = true;
                continue;
            }
            const angular = angulars.get(i) as AngularVelocity;
            const wx = angular.xRadiansPerSecond * halfStep, wy = angular.yRadiansPerSecond * halfStep, wz = angular.zRadiansPerSecond * halfStep;
            if (wx === STILL && wy === STILL && wz === STILL) continue;
            if ((bodies.get(i) as PhysicsBody).motionType === BodyMotionType.Static) continue;
            turned = true;
            turnRotationAt(rotations, r, wx, wy, wz);
        }
        if (!turned) return Unchanged;
        this.movedAny = true;
        return undefined;
    };
}

import {Unchanged} from "../core/entityQueryStream";
import type {ColumnSpan} from "../core/entityQueryStream";
import {System} from "../core/system";
import {Vec} from "../math/types/vec";
import {AngularVelocity} from "../motion/angularVelocity";
import {MovedOutsidePhysics} from "../motion/externallyMoved";
import {MotionStep} from "../motion/motionStep";
import {Velocity} from "../motion/velocity";
import {BodyMembershipSystem} from "./bodyMembershipSystem";
import {BodyMotionType} from "./bodyMotionType";
import {ContactSolverSystem} from "./contactSolverSystem";
import {throwMissingMotionStep} from "./missingMotionStep";
import {NO_SLOT} from "./ownerSlots";
import type {OwnerSlots} from "./ownerSlots";
import {PhysicsBody} from "./physicsBody";
import {VELOCITY_INTEGRATION_PRIORITY} from "./physicsPriorities";
import {PhysicsSettings} from "./physicsSettings";
import {PhysicsSystemGroup} from "./physicsSystemGroup";
import {PhysicsWorld} from "./physicsWorld";
import {Sleeping} from "./sleeping";
import {Trigger} from "./trigger";

const UNDAMPED = 1;
const NO_STEP_SECONDS = 0;
const INTEGRATION_STREAM = {read: {body: PhysicsBody}, write: {velocity: Velocity}, optional: {angular: AngularVelocity, trigger: Trigger}};

type IntegrationSpan = ColumnSpan<"body" | "velocity" | "angular" | "trigger">;

export class VelocityIntegrationSystem extends System {
    private readonly movingBodies = this.createEntityQuery([PhysicsBody, Velocity], [Sleeping, MovedOutsidePhysics]);
    private readonly defaultSettings = new PhysicsSettings();
    private stepOrUndefined: MotionStep | undefined;
    private stepSeconds = NO_STEP_SECONDS;
    private gravityX = 0;
    private gravityY = 0;
    private gravityZ = 0;
    private ignoreZ = false;
    private solverSlotsOrUndefined: OwnerSlots | undefined;

    override systemGroup() {
        return PhysicsSystemGroup;
    }

    override priority(): number {
        return VELOCITY_INTEGRATION_PRIORITY;
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this.movingBodies);
        this.world.ensureSystemExists(BodyMembershipSystem);
    }

    onUpdate(): void {
        const world = this.world, step = world.resources.tryGet(MotionStep);
        if (step !== undefined && step.tick !== world.time.tickCount) return;
        const settings = world.resources.tryGet(PhysicsSettings) ?? this.defaultSettings, gravity = settings.gravityUnitsPerSecondSquared;
        const physics = world.resources.tryGet(PhysicsWorld), solver = world.tryGetSystem(ContactSolverSystem);
        this.stepOrUndefined = step;
        this.stepSeconds = step?.stepSeconds ?? NO_STEP_SECONDS;
        this.gravityX = Vec.x(gravity);
        this.gravityY = Vec.y(gravity);
        this.gravityZ = Vec.z(gravity);
        this.ignoreZ = settings.ignoreZ;
        this.solverSlotsOrUndefined = solver !== undefined && solver.enabled && physics !== undefined && physics.isCurrent() ? physics.latestSnapshot.slots : undefined;
        this.movingBodies.stream(INTEGRATION_STREAM).consumeSpans(this.integrate);
    }

    private readonly integrate = (span: IntegrationSpan): typeof Unchanged | undefined => {
        const bodies = span.stores.body!, velocities = span.stores.velocity!, angulars = span.stores.angular, entities = span.entities;
        const solverSlots = span.stores.trigger === undefined ? this.solverSlotsOrUndefined : undefined;
        const stepSeconds = this.stepSeconds, gravityX = this.gravityX, gravityY = this.gravityY, gravityZ = this.gravityZ, keepZ = !this.ignoreZ;
        let integrated = false;
        for (let i = span.start; i < span.end; i++) {
            const body = bodies.get(i) as PhysicsBody;
            if (body.motionType !== BodyMotionType.Dynamic) continue;
            if (this.stepOrUndefined === undefined) throwMissingMotionStep(this.world, entities[i]);
            if (solverSlots !== undefined && solverSlots.slotOf(entities[i]) !== NO_SLOT) continue;
            integrated = true;
            const velocity = velocities.get(i) as Velocity;
            const gravityStep = body.gravityFactor * stepSeconds;
            const damping = UNDAMPED / (UNDAMPED + stepSeconds * body.linearDampingPerSecond);
            velocity.xUnitsPerSecond = (velocity.xUnitsPerSecond + gravityX * gravityStep) * damping;
            velocity.yUnitsPerSecond = (velocity.yUnitsPerSecond + gravityY * gravityStep) * damping;
            if (keepZ) velocity.zUnitsPerSecond = (velocity.zUnitsPerSecond + gravityZ * gravityStep) * damping;
            if (angulars === undefined) continue;
            const angular = angulars.get(i) as AngularVelocity;
            const angularDamping = UNDAMPED / (UNDAMPED + stepSeconds * body.angularDampingPerSecond);
            if (keepZ) {
                angular.xRadiansPerSecond *= angularDamping;
                angular.yRadiansPerSecond *= angularDamping;
            }
            angular.zRadiansPerSecond *= angularDamping;
        }
        if (!integrated) return Unchanged;
        if (angulars !== undefined) angulars.markBlockAt(span.start, this.world.changeStamps.current);
        return undefined;
    };
}

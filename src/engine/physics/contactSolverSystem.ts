import {entityLabel} from "../core/entityLabel";
import type {Entity} from "../core/entity";
import {Unchanged} from "../core/entityQueryStream";
import type {ColumnSpan} from "../core/entityQueryStream";
import {System} from "../core/system";
import {MAT4_FLOATS_SHIFT, MAT4_TRANSLATION_X, MAT4_TRANSLATION_Y, MAT4_TRANSLATION_Z} from "../math/mat4Layout";
import {AngularVelocity} from "../motion/angularVelocity";
import {MotionStep} from "../motion/motionStep";
import {Velocity} from "../motion/velocity";
import {LocalToWorld} from "../translation/localToWorld";
import {BodyMotionType} from "./bodyMotionType";
import {BroadphaseSystem} from "./broadphaseSystem";
import type {OwnerSnapshot} from "./ownerSnapshot";
import {installPartTrees} from "./ownerPartTrees";
import {NO_SLOT} from "./ownerSlots";
import {PhysicsBody} from "./physicsBody";
import {CONTACT_SOLVER_PRIORITY} from "./physicsPriorities";
import {PhysicsSettings} from "./physicsSettings";
import {PhysicsSystemGroup} from "./physicsSystemGroup";
import {PhysicsWorld} from "./physicsWorld";
import {ContactSolver} from "./solver/contactSolver";
import {Trigger} from "./trigger";

const NO_STEP_SECONDS = 0;
const FLAT_Z = 0;
const ENTITIES_ONLY = {};
const BODY_STREAM = {read: {body: PhysicsBody}, optional: {velocity: Velocity, angular: AngularVelocity, localToWorld: LocalToWorld}};
const VELOCITY_STREAM = {read: {body: PhysicsBody}, write: {velocity: Velocity}, optional: {angular: AngularVelocity}};

type BodySpan = ColumnSpan<"body" | "velocity" | "angular" | "localToWorld">;
type MovingSpan = ColumnSpan<"body" | "velocity" | "angular">;
type TriggerSpan = ColumnSpan<never>;

export class ContactSolverSystem extends System {
    public readonly solver = new ContactSolver();
    private readonly bodies = this.createEntityQuery([PhysicsBody]);
    private readonly movingBodies = this.createEntityQuery([PhysicsBody, Velocity]);
    private readonly triggers = this.createEntityQuery([Trigger]);
    private readonly defaultSettings = new PhysicsSettings();
    private snapshotOrUndefined: OwnerSnapshot | undefined;

    override systemGroup() {
        return PhysicsSystemGroup;
    }

    override priority(): number {
        return CONTACT_SOLVER_PRIORITY;
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this.movingBodies);
        this.world.getOrCreateSystem(BroadphaseSystem).partTreeInstaller = installPartTrees;
    }

    onUpdate(): void {
        const world = this.world, step = world.resources.tryGet(MotionStep), physics = world.resources.tryGet(PhysicsWorld);
        if (step === undefined || step.tick !== world.time.tickCount || step.stepSeconds <= NO_STEP_SECONDS) return;
        if (physics === undefined || !physics.isCurrent()) return;
        const snapshot = physics.latestSnapshot, solver = this.solver;
        this.snapshotOrUndefined = snapshot;
        solver.beginTick(snapshot);
        this.bodies.stream(BODY_STREAM).consumeSpans(this.readBodies);
        this.triggers.stream(ENTITIES_ONLY).consumeSpans(this.markTriggers);
        solver.findContacts();
        if (solver.contacts.count === 0) return;
        solver.solve(world.resources.tryGet(PhysicsSettings) ?? this.defaultSettings, step.stepSeconds);
        this.movingBodies.stream(VELOCITY_STREAM).consumeSpans(this.writeVelocities);
    }

    private readonly readBodies = (span: BodySpan): void => {
        const snapshot = this.snapshotOrUndefined!, slots = snapshot.slots, ignoreZ = snapshot.ignoreZ, table = this.solver.bodies;
        const bodies = span.stores.body!, velocities = span.stores.velocity, angulars = span.stores.angular, matrices = span.cols.localToWorld;
        const entities = span.entities;
        for (let i = span.start; i < span.end; i++) {
            const slot = slots.slotOf(entities[i]);
            if (slot === NO_SLOT) continue;
            const body = bodies.get(i) as PhysicsBody;
            table.setMaterial(slot, body.friction, body.restitution);
            if (body.motionType === BodyMotionType.Static) continue;
            if (matrices === undefined) this.throwMissingLocalToWorld(entities[i]);
            const m = i << MAT4_FLOATS_SHIFT;
            table.setOrigin(slot, matrices[m + MAT4_TRANSLATION_X], matrices[m + MAT4_TRANSLATION_Y], ignoreZ ? FLAT_Z : matrices[m + MAT4_TRANSLATION_Z]);
            if (velocities !== undefined) {
                const velocity = velocities.get(i) as Velocity;
                table.setVelocity(slot, velocity.xUnitsPerSecond, velocity.yUnitsPerSecond, velocity.zUnitsPerSecond);
            }
            if (angulars !== undefined) {
                const angular = angulars.get(i) as AngularVelocity;
                table.setAngularVelocity(slot, angular.xRadiansPerSecond, angular.yRadiansPerSecond, angular.zRadiansPerSecond);
            }
            if (body.motionType !== BodyMotionType.Dynamic) continue;
            table.makeDynamic(slot, 1 / body.mass);
            if (angulars !== undefined) table.writeInverseInertiaOfParts(snapshot.parts, slots, slot, body.mass, ignoreZ);
        }
    };

    private readonly markTriggers = (span: TriggerSpan): void => {
        const slots = this.snapshotOrUndefined!.slots, table = this.solver.bodies, entities = span.entities;
        for (let i = span.start; i < span.end; i++) {
            const slot = slots.slotOf(entities[i]);
            if (slot !== NO_SLOT) table.markTrigger(slot);
        }
    };

    private readonly writeVelocities = (span: MovingSpan): typeof Unchanged | undefined => {
        const snapshot = this.snapshotOrUndefined!, slots = snapshot.slots, keepZ = !snapshot.ignoreZ, table = this.solver.bodies;
        const velocities = span.stores.velocity!, angulars = span.stores.angular, entities = span.entities;
        let wrote = false;
        for (let i = span.start; i < span.end; i++) {
            const slot = slots.slotOf(entities[i]);
            if (slot === NO_SLOT || !table.isDynamic(slot) || !table.isTouching(slot)) continue;
            wrote = true;
            const velocity = velocities.get(i) as Velocity;
            velocity.xUnitsPerSecond = table.velocityX[slot];
            velocity.yUnitsPerSecond = table.velocityY[slot];
            if (keepZ) velocity.zUnitsPerSecond = table.velocityZ[slot];
            if (angulars === undefined) continue;
            const angular = angulars.get(i) as AngularVelocity;
            if (keepZ) {
                angular.xRadiansPerSecond = table.angularX[slot];
                angular.yRadiansPerSecond = table.angularY[slot];
            }
            angular.zRadiansPerSecond = table.angularZ[slot];
        }
        if (!wrote) return Unchanged;
        if (angulars !== undefined) angulars.markBlockAt(span.start, this.world.changeStamps.current);
        return undefined;
    };

    private throwMissingLocalToWorld(entity: Entity): never {
        throw new Error(`body ${entityLabel(this.world, entity)} has colliders but no LocalToWorld: add LocalToWorld so its colliders follow it, or make it Static`);
    }
}

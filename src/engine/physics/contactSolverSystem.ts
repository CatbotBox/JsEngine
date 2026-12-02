import {entityLabel} from "../core/entityLabel";
import type {Entity} from "../core/entity";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import {Unchanged} from "../core/entityQueryStream";
import type {ColumnSpan} from "../core/entityQueryStream";
import {System} from "../core/system";
import {MAT4_FLOATS_SHIFT, MAT4_TRANSLATION_X, MAT4_TRANSLATION_Y, MAT4_TRANSLATION_Z} from "../math/mat4Layout";
import {AngularVelocity} from "../motion/angularVelocity";
import {MovedOutsidePhysics} from "../motion/externallyMoved";
import {MotionStep} from "../motion/motionStep";
import {Velocity} from "../motion/velocity";
import {LocalToWorld} from "../translation/localToWorld";
import {BodyMotionType} from "./bodyMotionType";
import {BroadphaseSystem} from "./broadphaseSystem";
import type {OwnerSnapshot} from "./ownerSnapshot";
import {installPartTrees} from "./ownerPartTrees";
import {NO_SLOT} from "./ownerSlots";
import {PhysicsBody} from "./physicsBody";
import {PhysicsSettings} from "./physicsSettings";
import {PhysicsSystemGroup} from "./physicsSystemGroup";
import {PhysicsWorld} from "./physicsWorld";
import {Sleeping} from "./sleeping";
import type {BodySleep} from "./solver/bodySleep";
import {ContactSolver} from "./solver/contactSolver";
import {Trigger} from "./trigger";
import type {SystemCtor} from "../core/system";

const NO_STEP_SECONDS = 0;
const NO_TICK = -1;
const FLAT_Z = 0;
const ENTITIES_ONLY = {};
const BODY_STREAM = {read: {body: PhysicsBody}, optional: {velocity: Velocity, angular: AngularVelocity, localToWorld: LocalToWorld, sleeping: Sleeping, movedOutside: MovedOutsidePhysics}};
const VELOCITY_STREAM = {read: {body: PhysicsBody}, write: {velocity: Velocity}, optional: {angular: AngularVelocity, sleeping: Sleeping}};

type BodySpan = ColumnSpan<"body" | "velocity" | "angular" | "localToWorld" | "sleeping" | "movedOutside">;
type MovingSpan = ColumnSpan<"body" | "velocity" | "angular" | "sleeping">;
type TriggerSpan = ColumnSpan<never>;

export class ContactSolverSystem extends System {
    public readonly solver = new ContactSolver();
    private readonly bodies = this.createEntityQuery([PhysicsBody]);
    private readonly movingBodies = this.createEntityQuery([PhysicsBody, Velocity]);
    private readonly triggers = this.createEntityQuery([Trigger]);
    private readonly defaultSettings = new PhysicsSettings();
    private snapshotOrUndefined: OwnerSnapshot | undefined;
    private solvedTick = NO_TICK;

    override systemGroup() {
        return PhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [BroadphaseSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this.movingBodies);
        this.world.getOrCreateSystem(BroadphaseSystem).partTreeInstaller = installPartTrees;
        this.world.ensureSystemExists(EntityCommandBufferSystem);
    }

    onUpdate(): void {
        const world = this.world, step = world.resources.tryGet(MotionStep), physics = world.resources.tryGet(PhysicsWorld);
        if (step === undefined || step.tick !== world.time.tickCount || step.stepSeconds <= NO_STEP_SECONDS) return;
        if (physics === undefined || !physics.isCurrent()) return;
        const snapshot = physics.latestSnapshot, solver = this.solver, sleep = solver.sleep;
        const settings = world.resources.tryGet(PhysicsSettings) ?? this.defaultSettings;
        this.snapshotOrUndefined = snapshot;
        solver.beginTick(snapshot);
        this.bodies.stream(BODY_STREAM).consumeSpans(this.readBodies);
        this.triggers.stream(ENTITIES_ONLY).consumeSpans(this.markTriggers);
        sleep.wakeChangedIslands(settings);
        solver.findContacts();
        solver.solve(settings, step.stepSeconds);
        sleep.sleepStillIslands(solver.contacts, settings, step.stepSeconds);
        if (solver.steppedCount > 0 || sleep.tagCount > 0) this.movingBodies.stream(VELOCITY_STREAM).consumeSpans(this.writeVelocities);
        this.queueTagChanges(sleep);
        this.solvedTick = world.time.tickCount;
    }

    public solvedThisTick(): boolean {
        return this.solvedTick === this.world.time.tickCount;
    }

    private readonly readBodies = (span: BodySpan): void => {
        const snapshot = this.snapshotOrUndefined!, slots = snapshot.slots, ignoreZ = snapshot.ignoreZ, table = this.solver.bodies;
        const bodies = span.stores.body!, velocities = span.stores.velocity, angulars = span.stores.angular, matrices = span.cols.localToWorld;
        const entities = span.entities, tagged = span.stores.sleeping !== undefined, movedOutside = span.stores.movedOutside !== undefined;
        for (let i = span.start; i < span.end; i++) {
            const slot = slots.slotOf(entities[i]);
            if (slot === NO_SLOT) {
                if (tagged) this.solver.sleep.untag(entities[i]);
                continue;
            }
            const body = bodies.get(i) as PhysicsBody;
            table.setMaterial(slot, body.friction, body.restitution);
            if (tagged) table.markTagged(slot);
            if (body.canSleep) table.markSleepAllowed(slot);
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
            if (body.motionType !== BodyMotionType.Dynamic || movedOutside) continue;
            table.makeDynamic(slot, 1 / body.mass);
            table.setMotion(slot, body.gravityFactor, body.linearDampingPerSecond, body.angularDampingPerSecond);
            if (angulars === undefined) continue;
            if (tagged) table.deferCentreAndInverseInertia(slot, body.mass);
            else table.writeCentreAndInverseInertiaOfParts(snapshot.parts, slots, slot, body.mass, ignoreZ);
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
        if (span.stores.sleeping !== undefined && this.solver.sleep.untagCount === 0) return Unchanged;
        const snapshot = this.snapshotOrUndefined!, slots = snapshot.slots, keepZ = !snapshot.ignoreZ, table = this.solver.bodies;
        const velocities = span.stores.velocity!, angulars = span.stores.angular, entities = span.entities;
        let wrote = false;
        for (let i = span.start; i < span.end; i++) {
            const slot = slots.slotOf(entities[i]);
            if (slot === NO_SLOT || !table.hasNewVelocity(slot)) continue;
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

    private queueTagChanges(sleep: BodySleep): void {
        if (sleep.tagCount === 0 && sleep.untagCount === 0) return;
        const buffer = this.world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
        for (let k = 0; k < sleep.tagCount; k++) buffer.addComponent(sleep.tagEntities[k] as Entity, new Sleeping());
        for (let k = 0; k < sleep.untagCount; k++) buffer.removeComponent(sleep.untagEntities[k] as Entity, Sleeping);
    }

    private throwMissingLocalToWorld(entity: Entity): never {
        throw new Error(`body ${entityLabel(this.world, entity)} has colliders but no LocalToWorld: add LocalToWorld so its colliders follow it, or make it Static`);
    }
}

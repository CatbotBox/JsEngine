import type {Entity} from "../../core/entity";
import {AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z, AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z, AABB_STRIDE} from "../../datatypes/aabb";
import type {OwnerSlots} from "../ownerSlots";
import type {OwnerSnapshot} from "../ownerSnapshot";
import type {PhysicsSettings} from "../physicsSettings";
import {aabbEqualsAabb, aabbOverlapsAabb, copyAabb} from "../shapes/aabb";
import {NO_MEMBER, SleepIslands} from "./sleepIslands";
import {SleepRecords} from "./sleepRecords";
import type {SolverBodies} from "./solverBodies";
import type {SolverContacts} from "./solverContacts";

const INITIAL_SLOT_CAPACITY = 256;
const INITIAL_UNTAG_CAPACITY = 64;
const GROWTH_FACTOR = 2;
const FIRST_SLOT = 0;
const NOT_STILL_SECONDS = 0;
const WITH_DYNAMIC_PARTNERS = true, WITHOUT_DYNAMIC_PARTNERS = false;
const MISSING_SNAPSHOT = "BodySleep: call beginTick(snapshot) before waking or sleeping bodies";

function grownEntities(from: Uint32Array, length: number): Uint32Array {
    const grown = new Uint32Array(length);
    grown.set(from);
    return grown;
}

function grownFloats(from: Float64Array, length: number): Float64Array {
    const grown = new Float64Array(length);
    grown.set(from);
    return grown;
}

function grownSlots(from: Int32Array, length: number): Int32Array {
    const grown = new Int32Array(length);
    grown.set(from);
    return grown;
}

export class BodySleep {
    public wokenSlots: Int32Array = new Int32Array(INITIAL_SLOT_CAPACITY);
    public wokenCount = 0;
    public tagEntities: Uint32Array = new Uint32Array(INITIAL_SLOT_CAPACITY);
    public tagCount = 0;
    public untagEntities: Uint32Array = new Uint32Array(INITIAL_UNTAG_CAPACITY);
    public untagCount = 0;
    private ownerOf: Uint32Array = new Uint32Array(INITIAL_SLOT_CAPACITY);
    private stillSeconds: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    private previousBounds: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY * AABB_STRIDE);
    private anyStillSeconds = false;
    private readonly records = new SleepRecords();
    private readonly islands = new SleepIslands();
    private snapshotOrUndefined: OwnerSnapshot | undefined;

    public constructor(private readonly bodies: SolverBodies) {
    }

    public beginTick(snapshot: OwnerSnapshot): void {
        this.snapshotOrUndefined = snapshot;
        this.ensureSlotCapacity(snapshot.slots.capacity);
        this.wokenCount = 0;
        this.tagCount = 0;
        this.untagCount = 0;
    }

    public untag(entity: Entity): void {
        if (this.untagCount === this.untagEntities.length) this.untagEntities = grownEntities(this.untagEntities, this.untagEntities.length * GROWTH_FACTOR);
        this.untagEntities[this.untagCount++] = entity;
    }

    public wakeChangedIslands(settings: PhysicsSettings): void {
        const snapshot = this.requireSnapshot(), slots = snapshot.slots, slotEnd = this.bodies.slotEnd;
        if (!settings.sleepingEnabled) {
            this.forgetEverySleeper(slotEnd);
            return;
        }
        this.trackSlotChanges(slots, slotEnd);
        if (this.bodies.taggedCount === 0 && this.records.count === 0) return;
        this.markSleepers(snapshot, slotEnd);
        this.wakeIslandsThatChanged(slots, slotEnd, snapshot.ignoreZ);
    }

    public wakeIslandOf(slot: number): void {
        let member = slot;
        do {
            const next = this.records.nextMemberOf(member);
            this.wakeMember(member);
            member = next;
        } while (member !== slot);
    }

    public sleepStillIslands(contacts: SolverContacts, settings: PhysicsSettings, stepSeconds: number): void {
        if (!settings.sleepingEnabled) return;
        const snapshot = this.requireSnapshot(), bodies = this.bodies, islands = this.islands, slotEnd = bodies.slotEnd, planar = snapshot.ignoreZ;
        islands.reset(slotEnd);
        for (let m = 0; m < contacts.count; m++) {
            const a = contacts.bodyA[m], b = contacts.bodyB[m];
            if (bodies.isDynamic(b)) islands.join(a, b);
            else if (bodies.moves(b, planar)) islands.block(a);
        }
        const linearLimit = settings.sleepBelowUnitsPerSecond, angularLimit = settings.sleepBelowRadiansPerSecond;
        const linearLimitSquared = linearLimit * linearLimit, angularLimitSquared = angularLimit * angularLimit;
        for (let slot = FIRST_SLOT; slot < slotEnd; slot++) {
            if (!bodies.isAwakeDynamic(slot)) continue;
            if (bodies.isSleepAllowed(slot) && this.isStill(slot, planar, linearLimitSquared, angularLimitSquared)) {
                this.stillSeconds[slot] += stepSeconds;
                this.anyStillSeconds = true;
            } else this.stillSeconds[slot] = NOT_STILL_SECONDS;
            const root = islands.rootOf(slot);
            islands.stillSeconds[root] = Math.min(islands.stillSeconds[root], this.stillSeconds[slot]);
            if (islands.isBlocked(slot)) islands.block(root);
        }
        this.sleepIslandsStillFor(snapshot, settings.secondsToSleep);
    }

    private requireSnapshot(): OwnerSnapshot {
        if (this.snapshotOrUndefined === undefined) throw new Error(MISSING_SNAPSHOT);
        return this.snapshotOrUndefined;
    }

    private forgetEverySleeper(slotEnd: number): void {
        this.records.closeAll(slotEnd);
        if (this.anyStillSeconds) this.stillSeconds.fill(NOT_STILL_SECONDS, FIRST_SLOT, slotEnd);
        this.anyStillSeconds = false;
        const bodies = this.bodies;
        for (let slot = FIRST_SLOT; slot < slotEnd && bodies.taggedCount > 0; slot++) if (bodies.isTagged(slot)) this.untagAwake(slot);
    }

    private trackSlotChanges(slots: OwnerSlots, slotEnd: number): void {
        const entityOf = slots.entityOf, bounds = slots.bounds, ownerOf = this.ownerOf, previousBounds = this.previousBounds, bodies = this.bodies;
        for (let slot = FIRST_SLOT; slot < slotEnd; slot++) {
            const o = slot * AABB_STRIDE, replaced = ownerOf[slot] !== entityOf[slot];
            if (replaced) this.forgetReplacedOwner(slot, entityOf[slot] as Entity);
            else if (aabbEqualsAabb(previousBounds, o, bounds, o)) continue;
            copyAabb(previousBounds, o, bounds, o);
            if (slots.isLive(slot)) bodies.markNewOrMoved(slot);
        }
    }

    private forgetReplacedOwner(slot: number, newOwner: Entity): void {
        const records = this.records;
        if (records.has(slot)) {
            this.wakeOtherMembers(slot);
            records.close(slot);
        }
        this.stillSeconds[slot] = NOT_STILL_SECONDS;
        this.ownerOf[slot] = newOwner;
    }

    private markSleepers(snapshot: OwnerSnapshot, slotEnd: number): void {
        const bodies = this.bodies, records = this.records;
        for (let slot = FIRST_SLOT; slot < slotEnd; slot++) {
            if (!bodies.isTagged(slot)) continue;
            if (!bodies.isDynamic(slot) || bodies.isTrigger(slot) || !bodies.isSleepAllowed(slot)) {
                this.untagAwake(slot);
                continue;
            }
            if (!records.has(slot)) {
                this.record(snapshot, slot, WITH_DYNAMIC_PARTNERS);
                bodies.markNewSleeper(slot);
            }
            bodies.markSleeping(slot);
        }
    }

    private wakeIslandsThatChanged(slots: OwnerSlots, slotEnd: number, planar: boolean): void {
        const bodies = this.bodies, records = this.records, bounds = slots.bounds;
        for (let slot = FIRST_SLOT; slot < slotEnd && records.count > 0; slot++) {
            if (!records.has(slot)) continue;
            const changed = !bodies.isSleeping(slot) || bodies.moves(slot, planar) || !records.boundsUnchanged(slot, bounds)
                || !records.partnersUnchanged(slot, slots);
            if (changed) this.wakeIslandOf(slot);
        }
    }

    private wakeOtherMembers(slot: number): void {
        let member = this.records.nextMemberOf(slot);
        while (member !== slot) {
            const next = this.records.nextMemberOf(member);
            this.wakeMember(member);
            member = next;
        }
    }

    private wakeMember(slot: number): void {
        const bodies = this.bodies, sameOwner = this.ownerOf[slot] === this.requireSnapshot().slots.entityOf[slot];
        this.records.close(slot);
        this.stillSeconds[slot] = NOT_STILL_SECONDS;
        bodies.clearSleeping(slot);
        if (sameOwner && bodies.isTagged(slot)) this.untagAwake(slot);
        if (this.wokenCount === this.wokenSlots.length) this.wokenSlots = grownSlots(this.wokenSlots, this.wokenSlots.length * GROWTH_FACTOR);
        this.wokenSlots[this.wokenCount++] = slot;
    }

    private untagAwake(slot: number): void {
        const snapshot = this.requireSnapshot(), bodies = this.bodies;
        this.untag(snapshot.slots.entityOf[slot] as Entity);
        bodies.clearTagged(slot);
        bodies.writeDeferredCentreAndInverseInertia(snapshot.parts, snapshot.slots, slot, snapshot.ignoreZ);
    }

    private isStill(slot: number, planar: boolean, linearLimitSquared: number, angularLimitSquared: number): boolean {
        const bodies = this.bodies, vx = bodies.velocityX[slot], vy = bodies.velocityY[slot], wz = bodies.angularZ[slot];
        if (planar) return vx * vx + vy * vy <= linearLimitSquared && wz * wz <= angularLimitSquared;
        const vz = bodies.velocityZ[slot], wx = bodies.angularX[slot], wy = bodies.angularY[slot];
        return vx * vx + vy * vy + vz * vz <= linearLimitSquared && wx * wx + wy * wy + wz * wz <= angularLimitSquared;
    }

    private sleepIslandsStillFor(snapshot: OwnerSnapshot, secondsToSleep: number): void {
        const bodies = this.bodies, islands = this.islands, records = this.records, slots = snapshot.slots, slotEnd = bodies.slotEnd;
        let anyFellAsleep = false;
        for (let slot = FIRST_SLOT; slot < slotEnd; slot++) {
            if (!bodies.isAwakeDynamic(slot)) continue;
            const root = islands.rootOf(slot);
            if (islands.isBlocked(root) || islands.stillSeconds[root] < secondsToSleep) continue;
            bodies.stopAndMarkFellAsleep(slot);
            this.record(snapshot, slot, WITHOUT_DYNAMIC_PARTNERS);
            this.tagEntities[this.tagCount++] = slots.entityOf[slot];
            if (islands.firstMember[root] === NO_MEMBER) islands.firstMember[root] = slot;
            else records.linkNextMember(islands.lastMember[root], slot);
            islands.lastMember[root] = slot;
            anyFellAsleep = true;
        }
        if (!anyFellAsleep) return;
        for (let root = FIRST_SLOT; root < slotEnd; root++) {
            const first = islands.firstMember[root];
            if (first !== NO_MEMBER) records.linkNextMember(islands.lastMember[root], first);
        }
    }

    private record(snapshot: OwnerSnapshot, slot: number, dynamicPartners: boolean): void {
        const slots = snapshot.slots, bounds = slots.bounds, o = slot * AABB_STRIDE, bvh = snapshot.bvh, bodies = this.bodies;
        this.records.open(slot, bounds);
        const count = bvh.candidatesInAabb(bounds[o + AABB_MIN_X], bounds[o + AABB_MIN_Y], bounds[o + AABB_MIN_Z],
            bounds[o + AABB_MAX_X], bounds[o + AABB_MAX_Y], bounds[o + AABB_MAX_Z]);
        const candidates = bvh.candidates;
        for (let k = 0; k < count; k++) {
            const other = candidates[k];
            if (other === slot || bodies.isTrigger(other) || (!dynamicPartners && bodies.isDynamic(other))) continue;
            if (aabbOverlapsAabb(bounds, other * AABB_STRIDE, bounds, o)) this.records.addPartner(slot, other, slots.entityOf[other] as Entity, bounds);
        }
    }

    private ensureSlotCapacity(slotCapacity: number): void {
        this.records.ensureSlotCapacity(slotCapacity);
        if (slotCapacity <= this.ownerOf.length) return;
        const capacity = Math.max(slotCapacity, this.ownerOf.length * GROWTH_FACTOR);
        this.ownerOf = grownEntities(this.ownerOf, capacity);
        const stillSeconds = new Float64Array(capacity);
        stillSeconds.set(this.stillSeconds);
        this.stillSeconds = stillSeconds;
        this.previousBounds = grownFloats(this.previousBounds, capacity * AABB_STRIDE);
        this.tagEntities = new Uint32Array(capacity);
    }
}

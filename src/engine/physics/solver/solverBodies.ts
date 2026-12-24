import {grownFloat64} from "../../datatypes/grownArrays";
import type {ColliderParts} from "../colliderParts";
import type {OwnerSlots} from "../ownerSlots";
import {DEFAULT_FRICTION, NO_BOUNCE} from "../physicsBody";
import {
    CENTRE_OFFSET_FLOATS,
    CENTRE_OFFSET_X,
    CENTRE_OFFSET_Y,
    CENTRE_OFFSET_Z,
    INERTIA_STRIDE,
    writeCentreOffsetAndInverseInertia,
} from "./bodyInertia";

const INITIAL_SLOT_CAPACITY = 256;
const GROWTH_FACTOR = 2;
const NO_FLAGS = 0, DYNAMIC_FLAG = 1, TRIGGER_FLAG = 2, TOUCHING_FLAG = 4, TAGGED_FLAG = 8, SLEEP_ALLOWED_FLAG = 16, SLEEPING_FLAG = 32, PASSED_FLAG = 64;
const FELL_ASLEEP_FLAG = 128, NEW_OR_MOVED_FLAG = 256, NEW_SLEEPER_FLAG = 512, STEPPED_FLAG = 1024;
const STILL = 0;
const IMMOVABLE = 0;
const NO_GRAVITY = 0;
const NO_DAMPING = 0;
const NO_DEFERRED_MASS = 0;
const NO_ARM = 0;
const NO_OFFSET = 0;
const FIRST_SLOT = 0;

export class SolverBodies {
    public slotEnd = 0;
    public taggedCount = 0;
    public sleepingCount = 0;
    public inverseMass: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public inverseInertia: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY * INERTIA_STRIDE);
    public velocityX: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public velocityY: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public velocityZ: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public angularX: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public angularY: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public angularZ: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public centreX: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public centreY: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public centreZ: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public originArmX: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public originArmY: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public originArmZ: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public friction: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public restitution: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public gravityFactor: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public linearDampingPerSecond: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public angularDampingPerSecond: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    private previousInverseMass: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    private deferredInertiaMass: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    private flags: Uint16Array = new Uint16Array(INITIAL_SLOT_CAPACITY);
    private readonly centreOffset = new Float64Array(CENTRE_OFFSET_FLOATS);

    public get capacity(): number {
        return this.flags.length;
    }

    public reset(slotEnd: number): void {
        if (slotEnd > this.capacity) this.grow(Math.max(slotEnd, this.capacity * GROWTH_FACTOR));
        this.slotEnd = slotEnd;
        const finished = this.previousInverseMass;
        this.previousInverseMass = this.inverseMass;
        this.inverseMass = finished;
        this.inverseMass.fill(IMMOVABLE, FIRST_SLOT, slotEnd);
        this.inverseInertia.fill(IMMOVABLE, FIRST_SLOT, slotEnd * INERTIA_STRIDE);
        this.velocityX.fill(STILL, FIRST_SLOT, slotEnd);
        this.velocityY.fill(STILL, FIRST_SLOT, slotEnd);
        this.velocityZ.fill(STILL, FIRST_SLOT, slotEnd);
        this.angularX.fill(STILL, FIRST_SLOT, slotEnd);
        this.angularY.fill(STILL, FIRST_SLOT, slotEnd);
        this.angularZ.fill(STILL, FIRST_SLOT, slotEnd);
        this.centreX.fill(STILL, FIRST_SLOT, slotEnd);
        this.centreY.fill(STILL, FIRST_SLOT, slotEnd);
        this.centreZ.fill(STILL, FIRST_SLOT, slotEnd);
        this.originArmX.fill(NO_ARM, FIRST_SLOT, slotEnd);
        this.originArmY.fill(NO_ARM, FIRST_SLOT, slotEnd);
        this.originArmZ.fill(NO_ARM, FIRST_SLOT, slotEnd);
        this.friction.fill(DEFAULT_FRICTION, FIRST_SLOT, slotEnd);
        this.restitution.fill(NO_BOUNCE, FIRST_SLOT, slotEnd);
        this.gravityFactor.fill(NO_GRAVITY, FIRST_SLOT, slotEnd);
        this.linearDampingPerSecond.fill(NO_DAMPING, FIRST_SLOT, slotEnd);
        this.angularDampingPerSecond.fill(NO_DAMPING, FIRST_SLOT, slotEnd);
        this.deferredInertiaMass.fill(NO_DEFERRED_MASS, FIRST_SLOT, slotEnd);
        this.flags.fill(NO_FLAGS, FIRST_SLOT, slotEnd);
        this.taggedCount = 0;
        this.sleepingCount = 0;
    }

    public setMaterial(slot: number, friction: number, restitution: number): void {
        this.friction[slot] = friction;
        this.restitution[slot] = restitution;
    }

    public setMotion(slot: number, gravityFactor: number, linearDampingPerSecond: number, angularDampingPerSecond: number): void {
        this.gravityFactor[slot] = gravityFactor;
        this.linearDampingPerSecond[slot] = linearDampingPerSecond;
        this.angularDampingPerSecond[slot] = angularDampingPerSecond;
    }

    public setOrigin(slot: number, x: number, y: number, z: number): void {
        this.centreX[slot] = x;
        this.centreY[slot] = y;
        this.centreZ[slot] = z;
    }

    public setVelocity(slot: number, x: number, y: number, z: number): void {
        this.velocityX[slot] = x;
        this.velocityY[slot] = y;
        this.velocityZ[slot] = z;
    }

    public setAngularVelocity(slot: number, x: number, y: number, z: number): void {
        this.angularX[slot] = x;
        this.angularY[slot] = y;
        this.angularZ[slot] = z;
    }

    public writeCentreAndInverseInertiaOfParts(parts: ColliderParts, slots: OwnerSlots, slot: number, mass: number, ignoreZ: boolean): void {
        const offset = this.centreOffset;
        writeCentreOffsetAndInverseInertia(parts, slots, slot, this.centreX[slot], this.centreY[slot], this.centreZ[slot], mass, ignoreZ,
            offset, this.inverseInertia, slot * INERTIA_STRIDE);
        const x = offset[CENTRE_OFFSET_X], y = offset[CENTRE_OFFSET_Y], z = offset[CENTRE_OFFSET_Z];
        if (x === NO_OFFSET && y === NO_OFFSET && z === NO_OFFSET) return;
        this.centreX[slot] += x;
        this.centreY[slot] += y;
        this.centreZ[slot] += z;
        this.originArmX[slot] = -x;
        this.originArmY[slot] = -y;
        this.originArmZ[slot] = -z;
    }

    public deferCentreAndInverseInertia(slot: number, mass: number): void {
        this.deferredInertiaMass[slot] = mass;
    }

    public writeDeferredCentreAndInverseInertia(parts: ColliderParts, slots: OwnerSlots, slot: number, ignoreZ: boolean): void {
        const mass = this.deferredInertiaMass[slot];
        if (mass === NO_DEFERRED_MASS) return;
        this.deferredInertiaMass[slot] = NO_DEFERRED_MASS;
        this.writeCentreAndInverseInertiaOfParts(parts, slots, slot, mass, ignoreZ);
    }

    public makeDynamic(slot: number, inverseMass: number): void {
        this.inverseMass[slot] = inverseMass;
        this.flags[slot] |= DYNAMIC_FLAG;
    }

    public hasNewInverseMass(slot: number): boolean {
        return this.inverseMass[slot] !== this.previousInverseMass[slot];
    }

    public markTrigger(slot: number): void {
        this.flags[slot] |= TRIGGER_FLAG;
    }

    public markTouching(slot: number): void {
        this.flags[slot] |= TOUCHING_FLAG;
    }

    public isDynamic(slot: number): boolean {
        return (this.flags[slot] & DYNAMIC_FLAG) !== NO_FLAGS;
    }

    public isTrigger(slot: number): boolean {
        return (this.flags[slot] & TRIGGER_FLAG) !== NO_FLAGS;
    }

    public isTouching(slot: number): boolean {
        return (this.flags[slot] & TOUCHING_FLAG) !== NO_FLAGS;
    }

    public markTagged(slot: number): void {
        this.flags[slot] |= TAGGED_FLAG;
        this.taggedCount++;
    }

    public clearTagged(slot: number): void {
        if (!this.isTagged(slot)) return;
        this.flags[slot] &= ~TAGGED_FLAG;
        this.taggedCount--;
    }

    public isTagged(slot: number): boolean {
        return (this.flags[slot] & TAGGED_FLAG) !== NO_FLAGS;
    }

    public markSleepAllowed(slot: number): void {
        this.flags[slot] |= SLEEP_ALLOWED_FLAG;
    }

    public isSleepAllowed(slot: number): boolean {
        return (this.flags[slot] & SLEEP_ALLOWED_FLAG) !== NO_FLAGS;
    }

    public markSleeping(slot: number): void {
        if (this.isSleeping(slot)) return;
        this.flags[slot] |= SLEEPING_FLAG;
        this.sleepingCount++;
    }

    public clearSleeping(slot: number): void {
        if (!this.isSleeping(slot)) return;
        this.flags[slot] &= ~SLEEPING_FLAG;
        this.sleepingCount--;
    }

    public isSleeping(slot: number): boolean {
        return (this.flags[slot] & SLEEPING_FLAG) !== NO_FLAGS;
    }

    public markNewSleeper(slot: number): void {
        this.flags[slot] |= NEW_SLEEPER_FLAG;
    }

    public isSleepingSincePreviousTick(slot: number): boolean {
        return (this.flags[slot] & (SLEEPING_FLAG | NEW_SLEEPER_FLAG)) === SLEEPING_FLAG;
    }

    public markNewOrMoved(slot: number): void {
        this.flags[slot] |= NEW_OR_MOVED_FLAG;
    }

    public isNewOrMoved(slot: number): boolean {
        return (this.flags[slot] & NEW_OR_MOVED_FLAG) !== NO_FLAGS;
    }

    public markStepped(slot: number): void {
        this.flags[slot] |= STEPPED_FLAG;
    }

    public isStepped(slot: number): boolean {
        return (this.flags[slot] & STEPPED_FLAG) !== NO_FLAGS;
    }

    public isAwakeDynamic(slot: number): boolean {
        return (this.flags[slot] & (DYNAMIC_FLAG | TRIGGER_FLAG | SLEEPING_FLAG)) === DYNAMIC_FLAG;
    }

    public markPassed(slot: number): void {
        this.flags[slot] |= PASSED_FLAG;
    }

    public isPassed(slot: number): boolean {
        return (this.flags[slot] & PASSED_FLAG) !== NO_FLAGS;
    }

    public isPassDue(slot: number): boolean {
        return (this.flags[slot] & (DYNAMIC_FLAG | TRIGGER_FLAG | SLEEPING_FLAG | PASSED_FLAG)) === DYNAMIC_FLAG;
    }

    public stopAndMarkFellAsleep(slot: number): void {
        this.setVelocity(slot, STILL, STILL, STILL);
        this.setAngularVelocity(slot, STILL, STILL, STILL);
        this.flags[slot] = (this.flags[slot] | FELL_ASLEEP_FLAG) & ~STEPPED_FLAG;
    }

    public hasNewVelocity(slot: number): boolean {
        return this.isDynamic(slot) && (this.flags[slot] & (TOUCHING_FLAG | FELL_ASLEEP_FLAG | STEPPED_FLAG)) !== NO_FLAGS;
    }

    public moves(slot: number, planar: boolean): boolean {
        if (this.velocityX[slot] !== STILL || this.velocityY[slot] !== STILL || this.angularZ[slot] !== STILL) return true;
        return !planar && (this.velocityZ[slot] !== STILL || this.angularX[slot] !== STILL || this.angularY[slot] !== STILL);
    }

    private grow(capacity: number): void {
        this.inverseMass = grownFloat64(this.inverseMass, capacity);
        this.previousInverseMass = new Float64Array(capacity);
        this.inverseInertia = new Float64Array(capacity * INERTIA_STRIDE);
        this.velocityX = new Float64Array(capacity);
        this.velocityY = new Float64Array(capacity);
        this.velocityZ = new Float64Array(capacity);
        this.angularX = new Float64Array(capacity);
        this.angularY = new Float64Array(capacity);
        this.angularZ = new Float64Array(capacity);
        this.centreX = new Float64Array(capacity);
        this.centreY = new Float64Array(capacity);
        this.centreZ = new Float64Array(capacity);
        this.originArmX = new Float64Array(capacity);
        this.originArmY = new Float64Array(capacity);
        this.originArmZ = new Float64Array(capacity);
        this.friction = new Float64Array(capacity);
        this.restitution = new Float64Array(capacity);
        this.gravityFactor = new Float64Array(capacity);
        this.linearDampingPerSecond = new Float64Array(capacity);
        this.angularDampingPerSecond = new Float64Array(capacity);
        this.deferredInertiaMass = new Float64Array(capacity);
        this.flags = new Uint16Array(capacity);
    }
}

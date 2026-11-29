import type {ColliderParts} from "../colliderParts";
import type {OwnerSlots} from "../ownerSlots";
import {DEFAULT_FRICTION, NO_BOUNCE} from "../physicsBody";
import {INERTIA_STRIDE, writeInverseInertiaAboutOrigin} from "./bodyInertia";

const INITIAL_SLOT_CAPACITY = 256;
const GROWTH_FACTOR = 2;
const NO_FLAGS = 0, DYNAMIC_FLAG = 1, TRIGGER_FLAG = 2, TOUCHING_FLAG = 4;
const STILL = 0;
const IMMOVABLE = 0;
const FIRST_SLOT = 0;

export class SolverBodies {
    public slotEnd = 0;
    public inverseMass: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public inverseInertia: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY * INERTIA_STRIDE);
    public velocityX: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public velocityY: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public velocityZ: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public angularX: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public angularY: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public angularZ: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public originX: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public originY: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public originZ: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public friction: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public restitution: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    private flags: Uint8Array = new Uint8Array(INITIAL_SLOT_CAPACITY);

    public get capacity(): number {
        return this.flags.length;
    }

    public reset(slotEnd: number): void {
        if (slotEnd > this.capacity) this.grow(Math.max(slotEnd, this.capacity * GROWTH_FACTOR));
        this.slotEnd = slotEnd;
        this.inverseMass.fill(IMMOVABLE, FIRST_SLOT, slotEnd);
        this.inverseInertia.fill(IMMOVABLE, FIRST_SLOT, slotEnd * INERTIA_STRIDE);
        this.velocityX.fill(STILL, FIRST_SLOT, slotEnd);
        this.velocityY.fill(STILL, FIRST_SLOT, slotEnd);
        this.velocityZ.fill(STILL, FIRST_SLOT, slotEnd);
        this.angularX.fill(STILL, FIRST_SLOT, slotEnd);
        this.angularY.fill(STILL, FIRST_SLOT, slotEnd);
        this.angularZ.fill(STILL, FIRST_SLOT, slotEnd);
        this.originX.fill(STILL, FIRST_SLOT, slotEnd);
        this.originY.fill(STILL, FIRST_SLOT, slotEnd);
        this.originZ.fill(STILL, FIRST_SLOT, slotEnd);
        this.friction.fill(DEFAULT_FRICTION, FIRST_SLOT, slotEnd);
        this.restitution.fill(NO_BOUNCE, FIRST_SLOT, slotEnd);
        this.flags.fill(NO_FLAGS, FIRST_SLOT, slotEnd);
    }

    public setMaterial(slot: number, friction: number, restitution: number): void {
        this.friction[slot] = friction;
        this.restitution[slot] = restitution;
    }

    public setOrigin(slot: number, x: number, y: number, z: number): void {
        this.originX[slot] = x;
        this.originY[slot] = y;
        this.originZ[slot] = z;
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

    public writeInverseInertiaOfParts(parts: ColliderParts, slots: OwnerSlots, slot: number, mass: number, ignoreZ: boolean): void {
        writeInverseInertiaAboutOrigin(parts, slots, slot, this.originX[slot], this.originY[slot], this.originZ[slot], mass, ignoreZ,
            this.inverseInertia, slot * INERTIA_STRIDE);
    }

    public makeDynamic(slot: number, inverseMass: number): void {
        this.inverseMass[slot] = inverseMass;
        this.flags[slot] |= DYNAMIC_FLAG;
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

    private grow(capacity: number): void {
        this.inverseMass = new Float64Array(capacity);
        this.inverseInertia = new Float64Array(capacity * INERTIA_STRIDE);
        this.velocityX = new Float64Array(capacity);
        this.velocityY = new Float64Array(capacity);
        this.velocityZ = new Float64Array(capacity);
        this.angularX = new Float64Array(capacity);
        this.angularY = new Float64Array(capacity);
        this.angularZ = new Float64Array(capacity);
        this.originX = new Float64Array(capacity);
        this.originY = new Float64Array(capacity);
        this.originZ = new Float64Array(capacity);
        this.friction = new Float64Array(capacity);
        this.restitution = new Float64Array(capacity);
        this.flags = new Uint8Array(capacity);
    }
}

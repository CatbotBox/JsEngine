import {ENTITY_INDEX_MASK, NULL_ENTITY} from "../core/entity";
import type {Entity} from "../core/entity";
import {AABB_STRIDE} from "../datatypes/aabb";
import {copyAabb, growAabbToInclude, writeEmptyAabb} from "./shapes/aabb";

export const NO_SLOT = -1;

const INITIAL_SLOT_CAPACITY = 256;
const INITIAL_INDEX_CAPACITY = 1024;
const GROWTH_FACTOR = 2;
const UNCHANGED = 0, CHANGED = 1;

function grownInts(from: Int32Array, length: number, fill: number): Int32Array {
    const to = new Int32Array(length);
    to.fill(fill, from.length);
    to.set(from);
    return to;
}

export class OwnerSlots {
    public slotEnd = 0;
    public entityOf: Uint32Array = new Uint32Array(INITIAL_SLOT_CAPACITY);
    public bounds: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY * AABB_STRIDE);
    public firstPart: Int32Array = new Int32Array(INITIAL_SLOT_CAPACITY);
    public partCount: Int32Array = new Int32Array(INITIAL_SLOT_CAPACITY);
    public acquired: Int32Array = new Int32Array(INITIAL_SLOT_CAPACITY);
    public acquiredCount = 0;
    public released: Int32Array = new Int32Array(INITIAL_SLOT_CAPACITY);
    public releasedCount = 0;
    private slotOfIndex: Int32Array = new Int32Array(INITIAL_INDEX_CAPACITY).fill(NO_SLOT);
    private free: Int32Array = new Int32Array(INITIAL_SLOT_CAPACITY);
    private freeCount = 0;
    private changed: Uint8Array = new Uint8Array(INITIAL_SLOT_CAPACITY);
    private changedCount = 0;

    public get capacity(): number {
        return this.entityOf.length;
    }

    public get liveCount(): number {
        return this.slotEnd - this.freeCount;
    }

    public slotOf(entity: Entity): number {
        const index = entity & ENTITY_INDEX_MASK;
        if (index >= this.slotOfIndex.length) return NO_SLOT;
        const slot = this.slotOfIndex[index];
        return slot !== NO_SLOT && this.entityOf[slot] === entity ? slot : NO_SLOT;
    }

    public acquire(entity: Entity): number {
        const slot = this.freeCount > 0 ? this.free[--this.freeCount] : this.slotEnd++;
        if (slot >= this.capacity) this.grow(this.capacity * GROWTH_FACTOR);
        const index = entity & ENTITY_INDEX_MASK;
        if (index >= this.slotOfIndex.length) this.slotOfIndex = grownInts(this.slotOfIndex, Math.max(index + 1, this.slotOfIndex.length * GROWTH_FACTOR), NO_SLOT);
        this.slotOfIndex[index] = slot;
        this.entityOf[slot] = entity;
        this.partCount[slot] = 0;
        this.markChanged(slot);
        writeEmptyAabb(this.bounds, slot * AABB_STRIDE);
        return slot;
    }

    public isLive(slot: number): boolean {
        return this.entityOf[slot] !== NULL_ENTITY;
    }

    public include(slot: number, partBounds: Float64Array, part: number): void {
        const target = slot * AABB_STRIDE, source = part * AABB_STRIDE;
        if (this.partCount[slot]++ === 0) copyAabb(this.bounds, target, partBounds, source);
        else growAabbToInclude(this.bounds, target, partBounds, source);
    }

    public clearParts(): void {
        this.partCount.fill(0, 0, this.slotEnd);
    }

    public releaseEmptyAndListChanges(): void {
        for (let slot = 0; slot < this.slotEnd; slot++) if (this.partCount[slot] === 0 && this.isLive(slot)) this.release(slot);
        this.acquiredCount = 0;
        this.releasedCount = 0;
        if (this.changedCount === 0) return;
        const changed = this.changed;
        for (let slot = 0; slot < this.slotEnd; slot++) {
            if (changed[slot] === UNCHANGED) continue;
            if (this.isLive(slot)) this.acquired[this.acquiredCount++] = slot;
            else this.released[this.releasedCount++] = slot;
        }
    }

    public clearChanges(): void {
        for (let k = 0; k < this.acquiredCount; k++) this.unmarkChanged(this.acquired[k]);
        for (let k = 0; k < this.releasedCount; k++) this.unmarkChanged(this.released[k]);
        this.acquiredCount = 0;
        this.releasedCount = 0;
    }

    public liveSlotsInto(out: Int32Array): number {
        let count = 0;
        for (let slot = 0; slot < this.slotEnd; slot++) if (this.isLive(slot)) out[count++] = slot;
        return count;
    }

    private release(slot: number): void {
        const index = this.entityOf[slot] & ENTITY_INDEX_MASK;
        if (this.slotOfIndex[index] === slot) this.slotOfIndex[index] = NO_SLOT;
        this.entityOf[slot] = NULL_ENTITY;
        this.free[this.freeCount++] = slot;
        this.markChanged(slot);
        writeEmptyAabb(this.bounds, slot * AABB_STRIDE);
    }

    private markChanged(slot: number): void {
        if (this.changed[slot] === CHANGED) return;
        this.changed[slot] = CHANGED;
        this.changedCount++;
    }

    private unmarkChanged(slot: number): void {
        if (this.changed[slot] === UNCHANGED) return;
        this.changed[slot] = UNCHANGED;
        this.changedCount--;
    }

    private grow(capacity: number): void {
        const entityOf = new Uint32Array(capacity);
        entityOf.set(this.entityOf);
        this.entityOf = entityOf;
        const bounds = new Float64Array(capacity * AABB_STRIDE);
        bounds.set(this.bounds);
        this.bounds = bounds;
        const changed = new Uint8Array(capacity);
        changed.set(this.changed);
        this.changed = changed;
        this.firstPart = grownInts(this.firstPart, capacity, 0);
        this.partCount = grownInts(this.partCount, capacity, 0);
        this.free = grownInts(this.free, capacity, 0);
        this.acquired = grownInts(this.acquired, capacity, 0);
        this.released = grownInts(this.released, capacity, 0);
    }
}

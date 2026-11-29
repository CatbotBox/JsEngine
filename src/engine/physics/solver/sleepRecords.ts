import type {Entity} from "../../core/entity";
import {AABB_STRIDE} from "../../datatypes/aabb";
import type {OwnerSlots} from "../ownerSlots";

const NO_RECORD = -1;
const NO_PARTNER = -1;
const INITIAL_SLOT_CAPACITY = 256;
const INITIAL_PARTNER_CAPACITY = 256;
const GROWTH_FACTOR = 2;
const FIRST_SLOT = 0;

function grownInts(from: Int32Array, length: number, fill: number): Int32Array {
    const grown = new Int32Array(length).fill(fill);
    grown.set(from);
    return grown;
}

function grownFloats(from: Float64Array, length: number): Float64Array {
    const grown = new Float64Array(length);
    grown.set(from);
    return grown;
}

function sameBounds(a: Float64Array, aOffset: number, b: Float64Array, bOffset: number): boolean {
    for (let k = 0; k < AABB_STRIDE; k++) if (a[aOffset + k] !== b[bOffset + k]) return false;
    return true;
}

export class SleepRecords {
    public count = 0;
    private nextMember: Int32Array = new Int32Array(INITIAL_SLOT_CAPACITY).fill(NO_RECORD);
    private firstPartner: Int32Array = new Int32Array(INITIAL_SLOT_CAPACITY).fill(NO_PARTNER);
    private bounds: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY * AABB_STRIDE);
    private partnerSlot: Int32Array = new Int32Array(INITIAL_PARTNER_CAPACITY);
    private partnerEntity: Uint32Array = new Uint32Array(INITIAL_PARTNER_CAPACITY);
    private partnerBounds: Float64Array = new Float64Array(INITIAL_PARTNER_CAPACITY * AABB_STRIDE);
    private partnerNext: Int32Array = new Int32Array(INITIAL_PARTNER_CAPACITY);
    private partnerEnd = 0;
    private freePartner = NO_PARTNER;

    public ensureSlotCapacity(slotCapacity: number): void {
        if (slotCapacity <= this.nextMember.length) return;
        const capacity = Math.max(slotCapacity, this.nextMember.length * GROWTH_FACTOR);
        this.nextMember = grownInts(this.nextMember, capacity, NO_RECORD);
        this.firstPartner = grownInts(this.firstPartner, capacity, NO_PARTNER);
        this.bounds = grownFloats(this.bounds, capacity * AABB_STRIDE);
    }

    public has(slot: number): boolean {
        return this.nextMember[slot] !== NO_RECORD;
    }

    public nextMemberOf(slot: number): number {
        return this.nextMember[slot];
    }

    public open(slot: number, slotBounds: Float64Array): void {
        const o = slot * AABB_STRIDE;
        for (let k = 0; k < AABB_STRIDE; k++) this.bounds[o + k] = slotBounds[o + k];
        this.nextMember[slot] = slot;
        this.firstPartner[slot] = NO_PARTNER;
        this.count++;
    }

    public linkNextMember(slot: number, next: number): void {
        this.nextMember[slot] = next;
    }

    public addPartner(slot: number, partner: number, partnerEntity: Entity, slotBounds: Float64Array): void {
        const node = this.allocatePartner(), o = node * AABB_STRIDE, from = partner * AABB_STRIDE;
        this.partnerSlot[node] = partner;
        this.partnerEntity[node] = partnerEntity;
        for (let k = 0; k < AABB_STRIDE; k++) this.partnerBounds[o + k] = slotBounds[from + k];
        this.partnerNext[node] = this.firstPartner[slot];
        this.firstPartner[slot] = node;
    }

    public close(slot: number): void {
        let node = this.firstPartner[slot];
        while (node !== NO_PARTNER) {
            const next = this.partnerNext[node];
            this.partnerNext[node] = this.freePartner;
            this.freePartner = node;
            node = next;
        }
        this.firstPartner[slot] = NO_PARTNER;
        this.nextMember[slot] = NO_RECORD;
        this.count--;
    }

    public closeAll(slotEnd: number): void {
        for (let slot = FIRST_SLOT; slot < slotEnd && this.count > 0; slot++) if (this.has(slot)) this.close(slot);
    }

    public boundsUnchanged(slot: number, slotBounds: Float64Array): boolean {
        return sameBounds(this.bounds, slot * AABB_STRIDE, slotBounds, slot * AABB_STRIDE);
    }

    public partnersUnchanged(slot: number, slots: OwnerSlots): boolean {
        const entityOf = slots.entityOf, slotBounds = slots.bounds;
        for (let node = this.firstPartner[slot]; node !== NO_PARTNER; node = this.partnerNext[node]) {
            const partner = this.partnerSlot[node];
            if (entityOf[partner] !== this.partnerEntity[node]) return false;
            if (!sameBounds(this.partnerBounds, node * AABB_STRIDE, slotBounds, partner * AABB_STRIDE)) return false;
        }
        return true;
    }

    private allocatePartner(): number {
        if (this.freePartner !== NO_PARTNER) {
            const node = this.freePartner;
            this.freePartner = this.partnerNext[node];
            return node;
        }
        if (this.partnerEnd === this.partnerSlot.length) this.growPartners(this.partnerSlot.length * GROWTH_FACTOR);
        return this.partnerEnd++;
    }

    private growPartners(capacity: number): void {
        this.partnerSlot = grownInts(this.partnerSlot, capacity, NO_PARTNER);
        const entities = new Uint32Array(capacity);
        entities.set(this.partnerEntity);
        this.partnerEntity = entities;
        this.partnerBounds = grownFloats(this.partnerBounds, capacity * AABB_STRIDE);
        this.partnerNext = grownInts(this.partnerNext, capacity, NO_PARTNER);
    }
}

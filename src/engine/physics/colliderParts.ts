import type {OwnerSlots} from "./ownerSlots";
import {ShapeRecords} from "./shapeRecords";

const INITIAL_PART_CAPACITY = 256;

export class ColliderParts extends ShapeRecords {
    public count = 0;
    public ownerSlot = new Int32Array(INITIAL_PART_CAPACITY);
    public byOwner = new Int32Array(INITIAL_PART_CAPACITY);
    private cursor = new Int32Array(INITIAL_PART_CAPACITY);

    public constructor() {
        super(INITIAL_PART_CAPACITY);
    }

    public clear(): void {
        this.count = 0;
    }

    public add(slot: number): number {
        const part = this.count++;
        if (part === this.kind.length) this.ensureCapacity(this.count);
        this.ownerSlot[part] = slot;
        return part;
    }

    public groupByOwner(slots: OwnerSlots): void {
        const slotEnd = slots.slotEnd, first = slots.firstPart, counts = slots.partCount;
        if (this.cursor.length < slots.capacity) this.cursor = new Int32Array(slots.capacity);
        const cursor = this.cursor, owners = this.ownerSlot, byOwner = this.byOwner;
        let sum = 0;
        for (let slot = 0; slot < slotEnd; slot++) {
            first[slot] = sum;
            cursor[slot] = sum;
            sum += counts[slot];
        }
        for (let part = 0; part < this.count; part++) byOwner[cursor[owners[part]]++] = part;
    }

    protected override grow(capacity: number): void {
        super.grow(capacity);
        const ownerSlot = new Int32Array(capacity);
        ownerSlot.set(this.ownerSlot);
        this.ownerSlot = ownerSlot;
        this.byOwner = new Int32Array(capacity);
    }
}

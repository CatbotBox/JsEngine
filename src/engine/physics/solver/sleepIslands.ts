export const NO_MEMBER = -1;

const INITIAL_SLOT_CAPACITY = 256;
const GROWTH_FACTOR = 2;
const FIRST_SLOT = 0;
const FREE = 0, BLOCKED = 1;

export class SleepIslands {
    public stillSeconds: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public firstMember: Int32Array = new Int32Array(INITIAL_SLOT_CAPACITY);
    public lastMember: Int32Array = new Int32Array(INITIAL_SLOT_CAPACITY);
    private parent: Int32Array = new Int32Array(INITIAL_SLOT_CAPACITY);
    private blocked: Uint8Array = new Uint8Array(INITIAL_SLOT_CAPACITY);

    public reset(slotEnd: number): void {
        if (slotEnd > this.parent.length) this.grow(Math.max(slotEnd, this.parent.length * GROWTH_FACTOR));
        const parent = this.parent;
        for (let slot = FIRST_SLOT; slot < slotEnd; slot++) parent[slot] = slot;
        this.stillSeconds.fill(Infinity, FIRST_SLOT, slotEnd);
        this.firstMember.fill(NO_MEMBER, FIRST_SLOT, slotEnd);
        this.lastMember.fill(NO_MEMBER, FIRST_SLOT, slotEnd);
        this.blocked.fill(FREE, FIRST_SLOT, slotEnd);
    }

    public rootOf(slot: number): number {
        const parent = this.parent;
        let at = slot;
        while (parent[at] !== at) {
            parent[at] = parent[parent[at]];
            at = parent[at];
        }
        return at;
    }

    public join(a: number, b: number): void {
        const rootA = this.rootOf(a), rootB = this.rootOf(b);
        if (rootA === rootB) return;
        if (rootA < rootB) this.parent[rootB] = rootA;
        else this.parent[rootA] = rootB;
    }

    public block(slot: number): void {
        this.blocked[slot] = BLOCKED;
    }

    public isBlocked(slot: number): boolean {
        return this.blocked[slot] === BLOCKED;
    }

    private grow(capacity: number): void {
        this.stillSeconds = new Float64Array(capacity);
        this.firstMember = new Int32Array(capacity);
        this.lastMember = new Int32Array(capacity);
        this.parent = new Int32Array(capacity);
        this.blocked = new Uint8Array(capacity);
    }
}

import type {SolverBodies} from "./solverBodies";

const INITIAL_SLOT_CAPACITY = 256;
const GROWTH_FACTOR = 2;

export class SteppedSlots {
    public stepped: Int32Array = new Int32Array(INITIAL_SLOT_CAPACITY);
    public steppedCount = 0;
    public moving: Int32Array = new Int32Array(INITIAL_SLOT_CAPACITY);
    public movingCount = 0;

    public clear(): void {
        this.steppedCount = 0;
        this.movingCount = 0;
    }

    public collect(bodies: SolverBodies, planar: boolean): void {
        const slotEnd = bodies.slotEnd;
        if (slotEnd > this.stepped.length) {
            const capacity = Math.max(slotEnd, this.stepped.length * GROWTH_FACTOR);
            this.stepped = new Int32Array(capacity);
            this.moving = new Int32Array(capacity);
        }
        let stepped = 0, moving = 0;
        for (let slot = 0; slot < slotEnd; slot++) {
            if (bodies.isAwakeDynamic(slot)) {
                bodies.markStepped(slot);
                this.stepped[stepped++] = slot;
                this.moving[moving++] = slot;
            } else if (bodies.isTouching(slot) && !bodies.isDynamic(slot) && bodies.moves(slot, planar)) this.moving[moving++] = slot;
        }
        this.steppedCount = stepped;
        this.movingCount = moving;
    }
}

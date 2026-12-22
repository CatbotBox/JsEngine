const INITIAL_CAPACITY = 64;
const GROWTH_FACTOR = 2;
const ONE_RUN = 1;
const RUNS_PER_MERGE = 2;

function mergeFartherFirst(depths: Float32Array, from: Uint32Array, to: Uint32Array, start: number, middle: number, end: number): void {
    let left = start, right = middle;
    for (let position = start; position < end; position++) {
        const takesLeft = left < middle && (right >= end || depths[from[left]] >= depths[from[right]]);
        to[position] = takesLeft ? from[left++] : from[right++];
    }
}

export class DepthOrder {
    private _depths = new Float32Array(INITIAL_CAPACITY);
    private _runEnds = new Uint32Array(INITIAL_CAPACITY);
    private _slots = new Uint32Array(INITIAL_CAPACITY);
    private _merged = new Uint32Array(INITIAL_CAPACITY);
    private _count = 0;
    private _endedRuns = 0;
    private _lastDepth = Number.POSITIVE_INFINITY;

    public get isBackToFront(): boolean {
        return this._endedRuns === 0;
    }

    public begin(): void {
        this._count = 0;
        this._endedRuns = 0;
        this._lastDepth = Number.POSITIVE_INFINITY;
    }

    public add(depth: number): void {
        const slot = this._count++;
        if (slot === this._depths.length) this.grow();
        this._depths[slot] = depth;
        if (depth > this._lastDepth) this._runEnds[this._endedRuns++] = slot;
        this._lastDepth = depth;
    }

    public depthAt(slot: number): number {
        return this._depths[slot];
    }

    public slotsBackToFront(): Uint32Array {
        this._runEnds[this._endedRuns] = this._count;
        for (let slot = 0; slot < this._count; slot++) this._slots[slot] = slot;
        for (let runs = this._endedRuns + 1; runs > ONE_RUN;) runs = this.mergeNeighbouringRuns(runs);
        return this._slots;
    }

    private mergeNeighbouringRuns(runs: number): number {
        const ends = this._runEnds, from = this._slots, to = this._merged;
        let start = 0, mergedRuns = 0;
        for (let run = 0; run < runs; run += RUNS_PER_MERGE) {
            const middle = ends[run], end = run + 1 < runs ? ends[run + 1] : middle;
            mergeFartherFirst(this._depths, from, to, start, middle, end);
            ends[mergedRuns++] = end;
            start = end;
        }
        this._slots = to;
        this._merged = from;
        return mergedRuns;
    }

    private grow(): void {
        const capacity = this._depths.length * GROWTH_FACTOR;
        const depths = new Float32Array(capacity), runEnds = new Uint32Array(capacity);
        depths.set(this._depths);
        runEnds.set(this._runEnds);
        this._depths = depths;
        this._runEnds = runEnds;
        this._slots = new Uint32Array(capacity);
        this._merged = new Uint32Array(capacity);
    }
}

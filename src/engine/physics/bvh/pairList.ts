const INITIAL_PAIR_CAPACITY = 1024;
const GROWTH_FACTOR = 2;

export interface ReadonlyPairList {
    readonly pairCount: number;
    readonly pairA: Int32Array;
    readonly pairB: Int32Array;
}

export class PairList implements ReadonlyPairList {
    public pairCount = 0;
    public pairA = new Int32Array(INITIAL_PAIR_CAPACITY);
    public pairB = new Int32Array(INITIAL_PAIR_CAPACITY);

    public clear(): void {
        this.pairCount = 0;
    }

    public push(a: number, b: number): void {
        if (this.pairCount === this.pairA.length) this.grow();
        this.pairA[this.pairCount] = a;
        this.pairB[this.pairCount] = b;
        this.pairCount++;
    }

    public pushOrdered(a: number, b: number): void {
        if (a < b) this.push(a, b);
        else this.push(b, a);
    }

    public truncate(pairCount: number): void {
        this.pairCount = Math.min(pairCount, this.pairCount);
    }

    private grow(): void {
        const capacity = this.pairA.length * GROWTH_FACTOR;
        const pairA = new Int32Array(capacity), pairB = new Int32Array(capacity);
        pairA.set(this.pairA);
        pairB.set(this.pairB);
        this.pairA = pairA;
        this.pairB = pairB;
    }
}

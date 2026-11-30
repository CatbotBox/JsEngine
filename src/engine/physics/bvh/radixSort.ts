const RADIX_BITS = 10;
const RADIX_BUCKETS = 1 << RADIX_BITS;
const RADIX_MASK = RADIX_BUCKETS - 1;
const INITIAL_CAPACITY = 1024;

export class RadixSorter {
    public keys = new Uint32Array(INITIAL_CAPACITY);
    public values = new Int32Array(INITIAL_CAPACITY);
    private scratchKeys = new Uint32Array(INITIAL_CAPACITY);
    private scratchValues = new Int32Array(INITIAL_CAPACITY);
    private readonly counts = new Int32Array(RADIX_BUCKETS);

    public constructor(private readonly keyBits: number) {
    }

    public ensureCapacity(count: number): void {
        if (count <= this.keys.length) return;
        this.keys = new Uint32Array(count);
        this.values = new Int32Array(count);
        this.scratchKeys = new Uint32Array(count);
        this.scratchValues = new Int32Array(count);
    }

    public sort(count: number): void {
        for (let shift = 0; shift < this.keyBits; shift += RADIX_BITS) this.sortPass(count, shift);
    }

    private sortPass(count: number, shift: number): void {
        const keys = this.keys, values = this.values, outKeys = this.scratchKeys, outValues = this.scratchValues;
        const counts = this.counts;
        counts.fill(0);
        for (let i = 0; i < count; i++) counts[(keys[i] >>> shift) & RADIX_MASK]++;
        let sum = 0;
        for (let digit = 0; digit < RADIX_BUCKETS; digit++) {
            const digitCount = counts[digit];
            counts[digit] = sum;
            sum += digitCount;
        }
        for (let i = 0; i < count; i++) {
            const key = keys[i], slot = counts[(key >>> shift) & RADIX_MASK]++;
            outKeys[slot] = key;
            outValues[slot] = values[i];
        }
        this.keys = outKeys;
        this.values = outValues;
        this.scratchKeys = keys;
        this.scratchValues = values;
    }
}

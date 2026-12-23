const MIN_RECORDS = 1;
const GROWTH_FACTOR = 2;

export abstract class GpuRecordPacking {
    private _data: Float32Array;
    private _words: Uint32Array;
    private _count = 0;

    protected constructor(private readonly headerFloats: number, private readonly strideFloats: number, initialCapacity: number) {
        this._data = new Float32Array(this.floatsFor(initialCapacity));
        this._words = new Uint32Array(this._data.buffer);
    }

    public get data(): Float32Array {
        return this._data;
    }

    public get words(): Uint32Array {
        return this._words;
    }

    public get capacity(): number {
        return (this._data.length - this.headerFloats) / this.strideFloats;
    }

    public get count(): number {
        return this._count;
    }

    public get usedFloats(): number {
        return this.floatsFor(this._count);
    }

    public begin(count: number): void {
        if (count > this.capacity) {
            let capacity = this.capacity;
            while (capacity < count) capacity *= GROWTH_FACTOR;
            this._data = new Float32Array(this.floatsFor(capacity));
            this._words = new Uint32Array(this._data.buffer);
        }
        this._count = count;
        this._data.fill(0, 0, this.usedFloats);
    }

    private floatsFor(records: number): number {
        return this.headerFloats + Math.max(MIN_RECORDS, records) * this.strideFloats;
    }
}

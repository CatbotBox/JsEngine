export class AverageStat {
    private readonly samples: Float64Array;
    private count = 0;
    private next = 0;
    private sum = 0;

    public constructor(windowSize: number) {
        this.samples = new Float64Array(windowSize);
    }

    public get sampleSize(): number {
        return this.count;
    }

    public add(sample: number): void {
        this.sum += sample - this.samples[this.next];
        this.samples[this.next] = sample;
        this.next = (this.next + 1) % this.samples.length;
        this.count = Math.min(this.count + 1, this.samples.length);
    }

    public getAvg(): number {
        return this.count === 0 ? 0 : this.sum / this.count;
    }
}

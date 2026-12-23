const QUERIES_PER_FRAME = 64;
const QUERIES_PER_PASS = 2;
const BYTES_PER_QUERY = 8;
const NANOSECONDS_PER_MS = 1e6;
const TIMESTAMPS: GPUFeatureName = "timestamp-query";
const QUERY_RESOLVE = 0x0200, COPY_SOURCE = 0x0004, COPY_TARGET = 0x0008, MAP_READ = 0x0001;
const READ = 1;

export interface PassTime {
    readonly label: string;
    readonly startMs: number;
    readonly endMs: number;
}

type FrameListener = (passes: readonly PassTime[]) => void;

class TimedFrame {
    public readonly labels: string[] = [];
    public readonly queries: GPUQuerySet;
    private readonly resolved: GPUBuffer;
    private readonly readable: GPUBuffer;

    public constructor(private readonly device: GPUDevice) {
        const size = QUERIES_PER_FRAME * BYTES_PER_QUERY;
        this.queries = device.createQuerySet({type: "timestamp", count: QUERIES_PER_FRAME});
        this.resolved = device.createBuffer({size, usage: QUERY_RESOLVE | COPY_SOURCE});
        this.readable = device.createBuffer({size, usage: COPY_TARGET | MAP_READ});
    }

    public get full(): boolean {
        return (this.labels.length + 1) * QUERIES_PER_PASS > QUERIES_PER_FRAME;
    }

    public async takeTimes(): Promise<PassTime[]> {
        const labels = this.labels.splice(0), count = labels.length * QUERIES_PER_PASS, encoder = this.device.createCommandEncoder();
        encoder.resolveQuerySet(this.queries, 0, count, this.resolved, 0);
        encoder.copyBufferToBuffer(this.resolved, 0, this.readable, 0, count * BYTES_PER_QUERY);
        this.device.queue.submit([encoder.finish()]);
        await this.readable.mapAsync(READ);
        const times = new BigUint64Array(this.readable.getMappedRange().slice(0));
        this.readable.unmap();
        const millisecondsAt = (query: number): number => Number(times[query] - times[0]) / NANOSECONDS_PER_MS;
        return labels.map((label, pass) => ({label, startMs: millisecondsAt(pass * QUERIES_PER_PASS), endMs: millisecondsAt(pass * QUERIES_PER_PASS + 1)}));
    }
}

export class PassTimer {
    private readonly idle: TimedFrame[] = [];
    private device: GPUDevice | undefined;
    private frame: TimedFrame | undefined;

    public constructor(private readonly onFrame: FrameListener) {
        const timer = this, requestDevice = GPUAdapter.prototype.requestDevice, beginRenderPass = GPUCommandEncoder.prototype.beginRenderPass;
        GPUAdapter.prototype.requestDevice = async function (descriptor = {}) {
            return timer.device = await requestDevice.call(this, {...descriptor, requiredFeatures: [...descriptor.requiredFeatures ?? [], TIMESTAMPS]});
        };
        GPUCommandEncoder.prototype.beginRenderPass = function (descriptor) {
            return beginRenderPass.call(this, timer.timed(descriptor));
        };
    }

    public endFrame(): void {
        const frame = this.frame;
        this.frame = undefined;
        if (frame === undefined) return;
        void frame.takeTimes().then(passes => {
            this.idle.push(frame);
            this.onFrame(passes);
        });
    }

    private timed(descriptor: GPURenderPassDescriptor): GPURenderPassDescriptor {
        if (this.device === undefined) return descriptor;
        const frame = this.frame ??= this.idle.pop() ?? new TimedFrame(this.device);
        if (frame.full) return descriptor;
        const query = frame.labels.length * QUERIES_PER_PASS;
        frame.labels.push(descriptor.label ?? "unnamed");
        return {...descriptor, timestampWrites: {querySet: frame.queries, beginningOfPassWriteIndex: query, endOfPassWriteIndex: query + 1}};
    }
}

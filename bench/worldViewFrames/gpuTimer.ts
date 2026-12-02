import {GPU_BUFFER_USAGE} from "../../src/backends/gpu/gpuTypes";

export const TIMESTAMP_FEATURE: GPUFeatureName = "timestamp-query";

const TIMESTAMPS_PER_FRAME = 2;
const BEGIN_INDEX = 0;
const END_INDEX = 1;
const TIMESTAMP_BYTES = 8;
const RESOLVE_BYTES = TIMESTAMPS_PER_FRAME * TIMESTAMP_BYTES;
const NS_PER_MS = 1e6;
const QUERY_RESOLVE_USAGE = 0x0200;
const COPY_SRC_USAGE = 0x0004;
const MAP_READ_USAGE = 0x0001;
const MAP_MODE_READ = 0x0001;

export class GpuTimer {
    private readonly querySet: GPUQuerySet;
    private readonly resolveBuffer: GPUBuffer;
    private readonly freeReadbacks: GPUBuffer[] = [];

    public constructor(private readonly device: GPUDevice) {
        this.querySet = device.createQuerySet({type: "timestamp", count: TIMESTAMPS_PER_FRAME});
        this.resolveBuffer = device.createBuffer({size: RESOLVE_BYTES, usage: QUERY_RESOLVE_USAGE | COPY_SRC_USAGE});
    }

    public beginWrites(): GPURenderPassTimestampWrites {
        return {querySet: this.querySet, beginningOfPassWriteIndex: BEGIN_INDEX};
    }

    public endWrites(): GPURenderPassTimestampWrites {
        return {querySet: this.querySet, endOfPassWriteIndex: END_INDEX};
    }

    public resolveReturningReadback(encoder: GPUCommandEncoder): GPUBuffer {
        const readback = this.freeReadbacks.pop() ?? this.device.createBuffer({size: RESOLVE_BYTES, usage: GPU_BUFFER_USAGE.COPY_DST | MAP_READ_USAGE});
        encoder.resolveQuerySet(this.querySet, BEGIN_INDEX, TIMESTAMPS_PER_FRAME, this.resolveBuffer, 0);
        encoder.copyBufferToBuffer(this.resolveBuffer, 0, readback, 0, RESOLVE_BYTES);
        return readback;
    }

    public async elapsedMs(readback: GPUBuffer): Promise<number> {
        await readback.mapAsync(MAP_MODE_READ);
        const [begin, end] = new BigInt64Array(readback.getMappedRange());
        readback.unmap();
        this.freeReadbacks.push(readback);
        return Number(end - begin) / NS_PER_MS;
    }
}

import {asGpuBufferSource, GPU_BUFFER_USAGE} from "./gpuTypes";
import type {GpuBufferDevice} from "./gpuTypes";

const BUFFER_START = 0;

export class GpuGrowingBuffer {
    private _buffer: GPUBuffer | undefined;
    private capacityBytes = 0;

    public constructor(private readonly label: string, private readonly usage: number) {
    }

    public get buffer(): GPUBuffer | undefined {
        return this._buffer;
    }

    public uploadReturningWhetherReplaced(device: GpuBufferDevice, data: Float32Array | Uint32Array, usedElements: number): boolean {
        const replaced = this._buffer === undefined || data.byteLength > this.capacityBytes;
        if (replaced) {
            this._buffer?.destroy();
            this.capacityBytes = data.byteLength;
            this._buffer = device.createBuffer({label: this.label, size: this.capacityBytes, usage: this.usage | GPU_BUFFER_USAGE.COPY_DST});
        }
        device.queue.writeBuffer(this._buffer!, BUFFER_START, asGpuBufferSource(data), BUFFER_START, usedElements);
        return replaced;
    }

    public dispose(): void {
        this._buffer?.destroy();
        this._buffer = undefined;
    }
}

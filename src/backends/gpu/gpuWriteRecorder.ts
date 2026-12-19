import {bufferWriteRange, textureWriteRange} from "./gpuWriteRanges";
import type {GpuWriteRange} from "./gpuWriteRanges";
import {GpuWriteWindow} from "./gpuWriteWindow";

const NO_WINDOWS = 0;

export class GpuWriteRecorder {
    private readonly windows = new Set<GpuWriteWindow>();
    private readonly ids = new WeakMap<object, number>();
    private nextId = 0;

    public open(sharedOrNone: GpuWriteWindow | undefined): GpuWriteWindow {
        const window = new GpuWriteWindow(sharedOrNone);
        this.windows.add(window);
        return window;
    }

    public close(window: GpuWriteWindow): void {
        this.windows.delete(window);
        window.close();
    }

    public markUnprovable(): void {
        for (const window of this.windows) window.markUnprovable();
    }

    public recordBufferWrite(buffer: GPUBuffer, bufferOffset: number, data: GPUAllowSharedBufferSource, dataOffsetOrNone: number | undefined, sizeOrNone: number | undefined): void {
        if (this.windows.size > NO_WINDOWS) this.record(bufferWriteRange(this.idOf(buffer), bufferOffset, data, dataOffsetOrNone, sizeOrNone));
    }

    public recordTextureWrite(destination: GPUTexelCopyTextureInfo, data: GPUAllowSharedBufferSource, layout: GPUTexelCopyBufferLayout, size: GPUExtent3DStrict): void {
        if (this.windows.size > NO_WINDOWS) this.record(textureWriteRange(this.idOf(destination.texture), destination, data, layout, size));
    }

    private record(range: GpuWriteRange): void {
        for (const window of this.windows) window.record(range.key, range.region, range.bytes);
    }

    private idOf(resource: object): number {
        const known = this.ids.get(resource);
        if (known !== undefined) return known;
        const id = this.nextId++;
        this.ids.set(resource, id);
        return id;
    }
}

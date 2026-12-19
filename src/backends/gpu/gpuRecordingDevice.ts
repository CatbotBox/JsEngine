import type {GpuDevice, GpuQueue} from "./gpuTypes";
import type {GpuWriteRecorder} from "./gpuWriteRecorder";

class GpuRecordingQueue implements GpuQueue {
    public constructor(private readonly queue: GpuQueue, private readonly recorder: GpuWriteRecorder) {
    }

    public writeBuffer(buffer: GPUBuffer, bufferOffset: GPUSize64, data: GPUAllowSharedBufferSource, dataOffset?: GPUSize64, size?: GPUSize64): undefined {
        this.queue.writeBuffer(buffer, bufferOffset, data, dataOffset, size);
        this.recorder.recordBufferWrite(buffer, bufferOffset, data, dataOffset, size);
        return undefined;
    }

    public writeTexture(destination: GPUTexelCopyTextureInfo, data: GPUAllowSharedBufferSource, layout: GPUTexelCopyBufferLayout, size: GPUExtent3DStrict): undefined {
        this.queue.writeTexture(destination, data, layout, size);
        this.recorder.recordTextureWrite(destination, data, layout, size);
        return undefined;
    }

    public copyExternalImageToTexture(source: GPUCopyExternalImageSourceInfo, destination: GPUCopyExternalImageDestInfo, copySize: GPUExtent3DStrict): undefined {
        this.queue.copyExternalImageToTexture(source, destination, copySize);
        this.recorder.markUnprovable();
        return undefined;
    }

    public submit(commandBuffers: Iterable<GPUCommandBuffer>): undefined {
        this.queue.submit(commandBuffers);
        this.recorder.markUnprovable();
        return undefined;
    }

    public onSubmittedWorkDone(): Promise<undefined> {
        return this.queue.onSubmittedWorkDone();
    }
}

type ForwardedDeviceMethods = Omit<GpuDevice, "queue" | "createBuffer">;

export function recordingDevice(device: GpuDevice, recorder: GpuWriteRecorder): GpuDevice {
    const forwarded: ForwardedDeviceMethods = {
        createTexture: descriptor => device.createTexture(descriptor),
        createSampler: descriptor => device.createSampler(descriptor),
        createBindGroup: descriptor => device.createBindGroup(descriptor),
        createBindGroupLayout: descriptor => device.createBindGroupLayout(descriptor),
        createPipelineLayout: descriptor => device.createPipelineLayout(descriptor),
        createShaderModule: descriptor => device.createShaderModule(descriptor),
        createRenderPipeline: descriptor => device.createRenderPipeline(descriptor),
        createRenderPipelineAsync: descriptor => device.createRenderPipelineAsync(descriptor),
        pushErrorScope: filter => device.pushErrorScope(filter),
        popErrorScope: () => device.popErrorScope(),
        createCommandEncoder: descriptor => device.createCommandEncoder(descriptor),
    };
    const createBuffer = (descriptor: GPUBufferDescriptor): GPUBuffer => {
        if (descriptor.mappedAtCreation === true) recorder.markUnprovable();
        return device.createBuffer(descriptor);
    };
    return {...forwarded, createBuffer, queue: new GpuRecordingQueue(device.queue, recorder)};
}

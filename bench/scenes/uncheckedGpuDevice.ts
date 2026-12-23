import type {GpuCanvasContext, GpuCanvasSurface, GpuDevice, GpuQueue} from "../../src/backends/gpu/gpuTypes";

const NOTHING = 0;
const NO_ERROR = null;

export class GpuWork {
    public draws = NOTHING;
    public writtenBytes = NOTHING;
}

function workDone(): undefined {
    return undefined;
}

class UncheckedPass {
    public constructor(private readonly work: GpuWork) {
    }

    public setPipeline = workDone;
    public setBindGroup = workDone;
    public setVertexBuffer = workDone;
    public setIndexBuffer = workDone;
    public setScissorRect = workDone;
    public end = workDone;

    public draw(): undefined {
        this.work.draws++;
        return undefined;
    }

    public drawIndexed(): undefined {
        this.work.draws++;
        return undefined;
    }
}

class UncheckedQueue implements GpuQueue {
    public constructor(private readonly work: GpuWork) {
    }

    public submit = workDone;
    public copyExternalImageToTexture = workDone;

    public writeBuffer(_buffer: GPUBuffer, _bufferOffset: number, data: GPUAllowSharedBufferSource, _dataOffset?: number, size?: number): undefined {
        const view = data as unknown as {readonly byteLength: number; readonly BYTES_PER_ELEMENT?: number};
        this.work.writtenBytes += size === undefined ? view.byteLength : size * (view.BYTES_PER_ELEMENT ?? 1);
        return undefined;
    }

    public writeTexture(_destination: GPUTexelCopyTextureInfo, data: GPUAllowSharedBufferSource): undefined {
        this.work.writtenBytes += data.byteLength;
        return undefined;
    }

    public onSubmittedWorkDone(): Promise<undefined> {
        return Promise.resolve(undefined);
    }
}

function textureOf(descriptor: GPUTextureDescriptor): GPUTexture {
    return {...descriptor, createView: () => ({}), destroy: workDone} as unknown as GPUTexture;
}

export class UncheckedGpuDevice implements GpuDevice {
    public readonly work = new GpuWork();
    public readonly queue: GpuQueue = new UncheckedQueue(this.work);
    private readonly pass = new UncheckedPass(this.work) as unknown as GPURenderPassEncoder;

    public createBuffer(descriptor: GPUBufferDescriptor): GPUBuffer {
        return {size: descriptor.size, destroy: workDone} as unknown as GPUBuffer;
    }

    public createTexture(descriptor: GPUTextureDescriptor): GPUTexture {
        return textureOf(descriptor);
    }

    public createSampler(): GPUSampler {
        return {} as GPUSampler;
    }

    public createBindGroup(): GPUBindGroup {
        return {} as GPUBindGroup;
    }

    public createBindGroupLayout(): GPUBindGroupLayout {
        return {} as GPUBindGroupLayout;
    }

    public createPipelineLayout(): GPUPipelineLayout {
        return {} as GPUPipelineLayout;
    }

    public createShaderModule(): GPUShaderModule {
        return {getCompilationInfo: () => Promise.resolve({messages: []})} as unknown as GPUShaderModule;
    }

    public createRenderPipeline(): GPURenderPipeline {
        return {} as GPURenderPipeline;
    }

    public createRenderPipelineAsync(): Promise<GPURenderPipeline> {
        return Promise.resolve(this.createRenderPipeline());
    }

    public pushErrorScope(): undefined {
        return undefined;
    }

    public popErrorScope(): Promise<GPUError | null> {
        return Promise.resolve(NO_ERROR);
    }

    public createCommandEncoder(): GPUCommandEncoder {
        return {beginRenderPass: () => this.pass, finish: () => ({})} as unknown as GPUCommandEncoder;
    }
}

export class UncheckedCanvas implements GpuCanvasSurface, GpuCanvasContext {
    public width = NOTHING;
    public height = NOTHING;

    public getCurrentTexture(): GPUTexture {
        return textureOf({size: {width: this.width, height: this.height}, format: "bgra8unorm", usage: NOTHING});
    }
}

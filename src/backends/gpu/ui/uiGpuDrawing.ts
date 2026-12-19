import {asGpuBufferSource, GPU_BUFFER_USAGE} from "../gpuTypes";
import type {GpuDevice, GpuShader} from "../gpuTypes";
import type {GpuFrame} from "../gpuFrame";
import {
    UI_GPU_ALPHA_BLENDING,
    UI_GPU_BIND_GROUP,
    UI_GPU_DRAW_NAME,
    UI_GPU_FRAME_BINDING,
    UI_GPU_FRAME_FLOATS,
    UI_GPU_FRAMEBUFFER_HEIGHT_OFFSET,
    UI_GPU_FRAMEBUFFER_PX_PER_CANVAS_PX_X_OFFSET,
    UI_GPU_FRAMEBUFFER_PX_PER_CANVAS_PX_Y_OFFSET,
    UI_GPU_FRAMEBUFFER_WIDTH_OFFSET,
    UI_GPU_INSTANCES_BINDING,
    UI_GPU_QUAD_VERTICES,
    uiGpuBindGroupLayout,
    uiGpuDrawShader,
} from "./shaders/uiGpuDrawShader";
import {UI_GPU_INSTANCE_BYTES, UI_GPU_INSTANCE_WORDS} from "./uiGpuInstances";
import type {UiGpuInstances} from "./uiGpuInstances";

const FIRST_VERTEX = 0;
const FIRST_INSTANCE = 0;
const BUFFER_START = 0;

export class UiGpuDrawing {
    private readonly bindGroupLayout: GPUBindGroupLayout;
    private readonly pipelineLayout: GPUPipelineLayout;
    private readonly shader: GpuShader = uiGpuDrawShader();
    private readonly module: GPUShaderModule;
    private readonly pipelines = new Map<GPUTextureFormat, GPURenderPipeline>();
    private readonly frameUniforms: GPUBuffer;
    private readonly frameValues = new Float32Array(UI_GPU_FRAME_FLOATS);
    private instanceBuffer: GPUBuffer | undefined;
    private instanceCapacity = 0;
    private bindGroup: GPUBindGroup | undefined;

    public constructor(private readonly device: GpuDevice) {
        this.bindGroupLayout = device.createBindGroupLayout(uiGpuBindGroupLayout());
        this.pipelineLayout = device.createPipelineLayout({label: UI_GPU_DRAW_NAME, bindGroupLayouts: [this.bindGroupLayout]});
        this.module = device.createShaderModule({label: UI_GPU_DRAW_NAME, code: this.shader.code});
        this.frameUniforms = device.createBuffer({label: UI_GPU_DRAW_NAME, size: this.frameValues.byteLength, usage: GPU_BUFFER_USAGE.UNIFORM | GPU_BUFFER_USAGE.COPY_DST});
    }

    public draw(pass: GPURenderPassEncoder, frame: GpuFrame, instances: UiGpuInstances, framebufferWidthPx: number, framebufferHeightPx: number): void {
        const bindGroup = this.uploadInstances(instances);
        const values = this.frameValues;
        values[UI_GPU_FRAMEBUFFER_WIDTH_OFFSET] = framebufferWidthPx;
        values[UI_GPU_FRAMEBUFFER_HEIGHT_OFFSET] = framebufferHeightPx;
        values[UI_GPU_FRAMEBUFFER_PX_PER_CANVAS_PX_X_OFFSET] = framebufferWidthPx / frame.canvasWidthPx;
        values[UI_GPU_FRAMEBUFFER_PX_PER_CANVAS_PX_Y_OFFSET] = framebufferHeightPx / frame.canvasHeightPx;
        this.device.queue.writeBuffer(this.frameUniforms, BUFFER_START, asGpuBufferSource(values));
        pass.setPipeline(this.pipelineFor(frame.canvasFormat));
        pass.setBindGroup(UI_GPU_BIND_GROUP, bindGroup);
        pass.draw(UI_GPU_QUAD_VERTICES, instances.count, FIRST_VERTEX, FIRST_INSTANCE);
    }

    public dispose(): void {
        this.frameUniforms.destroy();
        this.instanceBuffer?.destroy();
        this.instanceBuffer = undefined;
        this.bindGroup = undefined;
    }

    private uploadInstances(instances: UiGpuInstances): GPUBindGroup {
        if (this.instanceBuffer === undefined || this.bindGroup === undefined || instances.capacity > this.instanceCapacity) {
            this.instanceBuffer?.destroy();
            this.instanceCapacity = instances.capacity;
            this.instanceBuffer = this.device.createBuffer({
                label: UI_GPU_DRAW_NAME,
                size: this.instanceCapacity * UI_GPU_INSTANCE_BYTES,
                usage: GPU_BUFFER_USAGE.STORAGE | GPU_BUFFER_USAGE.COPY_DST,
            });
            this.bindGroup = this.device.createBindGroup({
                label: UI_GPU_DRAW_NAME,
                layout: this.bindGroupLayout,
                entries: [
                    {binding: UI_GPU_FRAME_BINDING, resource: {buffer: this.frameUniforms}},
                    {binding: UI_GPU_INSTANCES_BINDING, resource: {buffer: this.instanceBuffer}},
                ],
            });
        }
        this.device.queue.writeBuffer(this.instanceBuffer, BUFFER_START, asGpuBufferSource(instances.words), BUFFER_START, instances.count * UI_GPU_INSTANCE_WORDS);
        return this.bindGroup;
    }

    private pipelineFor(format: GPUTextureFormat): GPURenderPipeline {
        let pipeline = this.pipelines.get(format);
        if (pipeline !== undefined) return pipeline;
        pipeline = this.device.createRenderPipeline({
            label: UI_GPU_DRAW_NAME,
            layout: this.pipelineLayout,
            vertex: {module: this.module, entryPoint: this.shader.vertexEntryPoint},
            fragment: {module: this.module, entryPoint: this.shader.fragmentEntryPoint, targets: [{format, blend: UI_GPU_ALPHA_BLENDING}]},
            primitive: {topology: "triangle-strip"},
        });
        this.pipelines.set(format, pipeline);
        return pipeline;
    }
}

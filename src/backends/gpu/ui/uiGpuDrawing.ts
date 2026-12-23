import {asGpuBufferSource, GPU_BUFFER_USAGE, GPU_TEXTURE_USAGE} from "../gpuTypes";
import type {GpuDevice, GpuShader} from "../gpuTypes";
import type {GpuFrame} from "../gpuFrame";
import {GpuGrowingBuffer} from "../gpuGrowingBuffer";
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
    UI_GPU_GLYPH_ATLAS_BINDING,
    UI_GPU_INSTANCES_BINDING,
    UI_GPU_QUAD_VERTICES,
    UI_GPU_TEXTURE_BIND_GROUP,
    uiGpuBindGroupLayout,
    uiGpuDrawShader,
    uiGpuTextureBindGroupLayout,
} from "./shaders/uiGpuDrawShader";
import type {UiGlyphAtlasUploads} from "./uiGlyphAtlas";
import {isUiGpuBoundTexture} from "./uiGpuBatches";
import type {UiGpuBatches, UiGpuTextureBinder, UiGpuTextureBinderFactory, UiGpuTextureBinders} from "./uiGpuBatches";
import {UiGpuImageTextures} from "./uiGpuImageTextures";
import {UI_GPU_INSTANCE_WORDS} from "./uiGpuInstances";
import type {UiGpuDrawnInstances} from "./uiGpuInstances";

const FIRST_VERTEX = 0;
const FIRST_BATCH = 0;
const BUFFER_START = 0;
const NO_SIDE_PX = 0;

export const UI_GLYPH_ATLAS_FORMAT: GPUTextureFormat = "r8unorm";

export class UiGpuDrawing implements UiGpuTextureBinders {
    private readonly bindGroupLayout: GPUBindGroupLayout;
    private readonly textureBindGroupLayout: GPUBindGroupLayout;
    private readonly pipelineLayout: GPUPipelineLayout;
    public readonly textures: UiGpuImageTextures;
    private readonly shader: GpuShader = uiGpuDrawShader();
    private readonly module: GPUShaderModule;
    private readonly pipelines = new Map<GPUTextureFormat, GPURenderPipeline>();
    private readonly frameUniforms: GPUBuffer;
    private readonly frameValues = new Float32Array(UI_GPU_FRAME_FLOATS);
    private readonly instanceBuffer = new GpuGrowingBuffer(UI_GPU_DRAW_NAME, GPU_BUFFER_USAGE.STORAGE);
    private atlasTexture: GPUTexture | undefined;
    private atlasSidePx = NO_SIDE_PX;
    private bindGroup: GPUBindGroup | undefined;
    private readonly binders = new Map<UiGpuTextureBinderFactory<UiGpuTextureBinder>, UiGpuTextureBinder>();

    public constructor(private readonly device: GpuDevice) {
        this.bindGroupLayout = device.createBindGroupLayout(uiGpuBindGroupLayout());
        this.textureBindGroupLayout = device.createBindGroupLayout(uiGpuTextureBindGroupLayout());
        this.pipelineLayout = device.createPipelineLayout({label: UI_GPU_DRAW_NAME, bindGroupLayouts: [this.bindGroupLayout, this.textureBindGroupLayout]});
        this.textures = new UiGpuImageTextures(device, this.textureBindGroupLayout);
        this.module = device.createShaderModule({label: UI_GPU_DRAW_NAME, code: this.shader.code});
        this.frameUniforms = device.createBuffer({label: UI_GPU_DRAW_NAME, size: this.frameValues.byteLength, usage: GPU_BUFFER_USAGE.UNIFORM | GPU_BUFFER_USAGE.COPY_DST});
    }

    public draw(
        pass: GPURenderPassEncoder, frame: GpuFrame, instances: UiGpuDrawnInstances, batches: UiGpuBatches, atlas: UiGlyphAtlasUploads, framebufferWidthPx: number, framebufferHeightPx: number,
    ): void {
        if (this.instanceBuffer.uploadReturningWhetherReplaced(this.device, instances.words, instances.count * UI_GPU_INSTANCE_WORDS)) this.bindGroup = undefined;
        const atlasTexture = this.atlasTextureFor(atlas);
        const bindGroup = this.bindGroup ??= this.bindGroupOf(this.instanceBuffer.buffer!, atlasTexture);
        this.uploadGlyphs(atlasTexture, atlas);
        const values = this.frameValues;
        values[UI_GPU_FRAMEBUFFER_WIDTH_OFFSET] = framebufferWidthPx;
        values[UI_GPU_FRAMEBUFFER_HEIGHT_OFFSET] = framebufferHeightPx;
        values[UI_GPU_FRAMEBUFFER_PX_PER_CANVAS_PX_X_OFFSET] = framebufferWidthPx / frame.canvasWidthPx;
        values[UI_GPU_FRAMEBUFFER_PX_PER_CANVAS_PX_Y_OFFSET] = framebufferHeightPx / frame.canvasHeightPx;
        this.device.queue.writeBuffer(this.frameUniforms, BUFFER_START, asGpuBufferSource(values));
        pass.setPipeline(this.pipelineFor(frame.canvasFormat));
        pass.setBindGroup(UI_GPU_BIND_GROUP, bindGroup);
        this.drawBatches(pass, instances, batches);
    }

    public drawNoInstances(): void {
        for (const binder of this.binders.values()) binder.beginFrame();
        for (const binder of this.binders.values()) binder.endFrame();
    }

    public binderOf<Binder extends UiGpuTextureBinder>(factory: UiGpuTextureBinderFactory<Binder>): Binder {
        let binder = this.binders.get(factory);
        if (binder === undefined) this.binders.set(factory, binder = factory(this.device, this.textureBindGroupLayout));
        return binder as Binder;
    }

    public dispose(): void {
        this.textures.dispose();
        for (const binder of this.binders.values()) binder.dispose();
        this.binders.clear();
        this.frameUniforms.destroy();
        this.instanceBuffer.dispose();
        this.atlasTexture?.destroy();
        this.atlasTexture = undefined;
        this.atlasSidePx = NO_SIDE_PX;
        this.bindGroup = undefined;
    }

    private drawBatches(pass: GPURenderPassEncoder, instances: UiGpuDrawnInstances, batches: UiGpuBatches): void {
        const textures = this.textures;
        let bound: GPUBindGroup | undefined;
        textures.beginFrame();
        for (const binder of this.binders.values()) binder.beginFrame();
        for (let batch = FIRST_BATCH; batch < batches.count; batch++) {
            const first = batches.firstInstanceOf(batch), end = batches.endOf(batch, instances.count);
            if (end <= first) continue;
            const texture = batches.textureOf(batch);
            const textureBindGroup = isUiGpuBoundTexture(texture) ? texture.bindGroupIn(this) : textures.bindGroupOf(texture);
            if (textureBindGroup !== bound) pass.setBindGroup(UI_GPU_TEXTURE_BIND_GROUP, bound = textureBindGroup);
            pass.draw(UI_GPU_QUAD_VERTICES, end - first, FIRST_VERTEX, first);
        }
        textures.endFrame();
        for (const binder of this.binders.values()) binder.endFrame();
    }

    private bindGroupOf(instanceBuffer: GPUBuffer, atlasTexture: GPUTexture): GPUBindGroup {
        return this.device.createBindGroup({
            label: UI_GPU_DRAW_NAME,
            layout: this.bindGroupLayout,
            entries: [
                {binding: UI_GPU_FRAME_BINDING, resource: {buffer: this.frameUniforms}},
                {binding: UI_GPU_INSTANCES_BINDING, resource: {buffer: instanceBuffer}},
                {binding: UI_GPU_GLYPH_ATLAS_BINDING, resource: atlasTexture.createView()},
            ],
        });
    }

    private atlasTextureFor(atlas: UiGlyphAtlasUploads): GPUTexture {
        if (this.atlasTexture !== undefined && atlas.sidePx === this.atlasSidePx) return this.atlasTexture;
        this.atlasTexture?.destroy();
        this.atlasSidePx = atlas.sidePx;
        this.atlasTexture = this.device.createTexture({
            label: UI_GPU_DRAW_NAME,
            size: {width: atlas.sidePx, height: atlas.sidePx},
            format: UI_GLYPH_ATLAS_FORMAT,
            usage: GPU_TEXTURE_USAGE.TEXTURE_BINDING | GPU_TEXTURE_USAGE.COPY_DST,
        });
        atlas.reuploadAll();
        this.bindGroup = undefined;
        return this.atlasTexture;
    }

    private uploadGlyphs(texture: GPUTexture, atlas: UiGlyphAtlasUploads): void {
        for (const upload of atlas.takeUploads()) {
            this.device.queue.writeTexture(
                {texture, origin: {x: upload.leftPx, y: upload.topPx}},
                asGpuBufferSource(upload.bytes),
                {bytesPerRow: upload.widthPx, rowsPerImage: upload.heightPx},
                {width: upload.widthPx, height: upload.heightPx},
            );
        }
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

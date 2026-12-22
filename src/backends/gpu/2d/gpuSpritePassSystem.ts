import type {System, SystemCtor} from "../../../engine/core";
import {FlatObjectPassSystem} from "../../../engine/rendering/flatObjectPassSystem";
import type {RenderPassCtor, RenderPassKind} from "../../../engine/rendering/renderPasses";
import {renderTargetDrawsWorld} from "../../../engine/rendering/renderCameraOverride";
import {Sprite} from "../../../engine/rendering/2d/sprite";
import {SpriteBoundsSystem} from "../../../engine/rendering/2d/spriteBoundsSystem";
import type {WorldViewRect} from "../../../engine/rendering/screenUnits";
import {PixelFramebuffer} from "../../pixels/pixelFramebuffer";
import {PixelPresenterResource} from "../../pixels/pixelPresenterResource";
import {PixelRenderSystemGroup} from "../../pixels/pixelRenderSystemGroup";
import {backgroundColorOf, PixelRenderSettings} from "../../pixels/pixelRenderSettings";
import {SpritePixelPassSettings} from "../../pixels/2d/spritePixelPassSettings";
import {spritePixelsToPx} from "../../pixels/2d/spritePixelRasterizer";
import {asGpuBufferSource, GPU_BUFFER_USAGE} from "../gpuTypes";
import type {GpuDevice} from "../gpuTypes";
import {GpuDeviceResource} from "../gpuDeviceResource";
import {GpuSceneSystemGroup} from "../gpuSceneSystemGroup";
import {gpuFrameOf} from "../gpuCanvasPixelPresenter";
import type {GpuFrame} from "../gpuFrame";
import {DEPTH_FORMAT} from "../gpuFrame";
import {FLOAT_BYTES} from "../gpuLightPacking";
import {effectiveRenderScale, GpuMeshPassSettings, renderTargetPx} from "../gpuMeshPassSettings";
import {GpuSpriteAtlas} from "./gpuSpriteAtlas";
import {GpuSpriteInstances, SPRITE_INSTANCE_FLOATS, spriteDepthFadeOf} from "./gpuSpriteInstances";
import {
    SPRITE,
    SPRITE_FRAME_BIND_GROUP,
    SPRITE_FRAME_BIND_GROUP_LAYOUT,
    SPRITE_FRAME_RENDER_SCALE_OFFSET,
    SPRITE_FRAME_SIZE_OFFSET,
    SPRITE_FRAME_UNIFORM_FLOATS,
    SPRITE_FRAME_UNIFORMS_BINDING,
    SPRITE_INSTANCE_VERTEX_BUFFER_SLOT,
    SPRITE_PAGE_BIND_GROUP,
    SPRITE_PAGE_BIND_GROUP_LAYOUT,
    SPRITE_PAGE_TEXTURE_BINDING,
    SPRITE_QUAD_VERTICES,
    SPRITE_VERTEX_BUFFERS,
} from "./shaders/spriteShader";

const UNSET = 0;
const EMPTY_SIDE = 0;
const FIRST_VERTEX = 0;
const FIRST_INSTANCE = 0;
const FRAME_Y = 1;
const NO_OPACITY = 0;
const NEARER_OR_LATER: GPUCompareFunction = "less-equal";

const ALPHA_BLENDING: GPUBlendState = {
    color: {srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha", operation: "add"},
    alpha: {srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add"},
};

export class GpuSpritePassSystem extends FlatObjectPassSystem<Sprite> {
    public static readonly renderPass: RenderPassKind = "sprites";

    private readonly _defaultMeshSettings = new GpuMeshPassSettings();
    private readonly _instances = new GpuSpriteInstances();
    private readonly _frameUniforms = new Float32Array(SPRITE_FRAME_UNIFORM_FLOATS);
    private readonly _pipelines = new Map<GPUTextureFormat, GPURenderPipeline>();

    private _gpu!: GpuDeviceResource;
    private _pipelineLayout!: GPUPipelineLayout;
    private _shaderModule: GPUShaderModule | undefined;
    private _frameUniformBuffer!: GPUBuffer;
    private _frameBindGroup!: GPUBindGroup;
    private _atlas!: GpuSpriteAtlas;
    private _instanceBuffer: GPUBuffer | undefined;
    private _instanceBufferBytes = 0;
    private _frameNumber = 0;
    private _unitPx = UNSET;
    private _maxDepthFade = UNSET;

    public constructor() {
        super(Sprite, SpriteBoundsSystem);
    }

    public get atlas(): GpuSpriteAtlas {
        return this._atlas;
    }

    override systemGroup() {
        return PixelRenderSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [GpuSceneSystemGroup];
    }

    protected override onCreate() {
        this.requireResourceForUpdate(SpritePixelPassSettings);
        super.onCreate();

        this._gpu = GpuDeviceResource.deviceOf(this.world);
        const device = this._gpu.device;
        const frameLayout = device.createBindGroupLayout(SPRITE_FRAME_BIND_GROUP_LAYOUT);
        const pageLayout = device.createBindGroupLayout(SPRITE_PAGE_BIND_GROUP_LAYOUT);
        this._pipelineLayout = device.createPipelineLayout({label: SPRITE.name, bindGroupLayouts: [frameLayout, pageLayout]});
        this._frameUniformBuffer = device.createBuffer({
            label: "sprite frame uniforms",
            size: SPRITE_FRAME_UNIFORM_FLOATS * FLOAT_BYTES,
            usage: GPU_BUFFER_USAGE.UNIFORM | GPU_BUFFER_USAGE.COPY_DST,
        });
        this._frameBindGroup = device.createBindGroup({
            label: "sprite frame",
            layout: frameLayout,
            entries: [{binding: SPRITE_FRAME_UNIFORMS_BINDING, resource: {buffer: this._frameUniformBuffer}}],
        });
        this._atlas = new GpuSpriteAtlas(device, view => device.createBindGroup({
            label: "sprite atlas page",
            layout: pageLayout,
            entries: [{binding: SPRITE_PAGE_TEXTURE_BINDING, resource: view}],
        }));
    }

    override onEnable(): void {
        this.world.renderers.add("gpu");
    }

    override onDisable(): void {
        this.world.renderers.remove("gpu");
    }

    override onDestroy(): void {
        this._atlas.dispose();
        this._frameUniformBuffer.destroy();
        this._instanceBuffer?.destroy();
        this._instanceBuffer = undefined;
    }

    onUpdate() {
        if (!renderTargetDrawsWorld(this.world)) return;
        const framebuffer = this.world.resources.tryGet(PixelFramebuffer);
        if (framebuffer === undefined || framebuffer.widthPx === EMPTY_SIDE || framebuffer.heightPx === EMPTY_SIDE) return;

        const settings = this.world.resources.get(SpritePixelPassSettings);
        const view = this.cameraViewOrUndefined();
        if (view === undefined) return;

        this._frameNumber++;
        this.collectInstances(view, framebuffer.pixelsPerScreenUnitX, settings.maxDepthFade);
        const meshSettings = this.world.resources.tryGet(GpuMeshPassSettings) ?? this._defaultMeshSettings;
        if (this._instances.count > 0) this.draw(framebuffer, meshSettings.renderScale);
        this._instances.forgetEntriesPastCount();
        this._atlas.evictUnused(this._frameNumber, meshSettings.evictUnusedAfterFrames);
    }

    private collectInstances(view: WorldViewRect, unitPx: number, maxDepthFade: number): void {
        this._unitPx = unitPx;
        this._maxDepthFade = maxDepthFade;
        this._instances.begin();
        this.drawObjectsIn(view);
        this._instances.writeAtlasPlacements();
    }

    protected override drawObject({image, tint, opacity}: Sprite, xFromViewLeft: number, yFromViewTop: number, depth: number): void {
        if (image === undefined || opacity <= NO_OPACITY || image.sizeX === EMPTY_SIDE || image.sizeY === EMPTY_SIDE) return;
        const unitPx = this._unitPx;
        this._instances.add(
            this._atlas.ensure(image, this._frameNumber),
            Math.floor(xFromViewLeft * unitPx),
            Math.floor(yFromViewTop * unitPx),
            spritePixelsToPx(image.sizeX, unitPx),
            spritePixelsToPx(image.sizeY, unitPx),
            depth,
            tint,
            opacity,
            spriteDepthFadeOf(depth, this._maxDepthFade),
        );
    }

    private draw(framebuffer: PixelFramebuffer, requestedRenderScale: number): void {
        const device = this._gpu.device;
        const widthPx = framebuffer.widthPx, heightPx = framebuffer.heightPx;
        const renderScale = effectiveRenderScale(requestedRenderScale, widthPx, heightPx);
        const uniforms = this._frameUniforms;
        uniforms[SPRITE_FRAME_SIZE_OFFSET] = widthPx;
        uniforms[SPRITE_FRAME_SIZE_OFFSET + FRAME_Y] = heightPx;
        uniforms[SPRITE_FRAME_RENDER_SCALE_OFFSET] = renderTargetPx(widthPx, renderScale) / widthPx;
        uniforms[SPRITE_FRAME_RENDER_SCALE_OFFSET + FRAME_Y] = renderTargetPx(heightPx, renderScale) / heightPx;
        device.queue.writeBuffer(this._frameUniformBuffer, 0, asGpuBufferSource(uniforms));
        const instanceBuffer = this.uploadInstances(device);

        const background = backgroundColorOf(this.world.resources.tryGet(PixelRenderSettings));
        const pass = this.presentedFrame().beginSpriteLayer(background, widthPx, heightPx, requestedRenderScale);
        pass.setPipeline(this.pipelineFor(this._gpu.format));
        pass.setBindGroup(SPRITE_FRAME_BIND_GROUP, this._frameBindGroup);
        pass.setVertexBuffer(SPRITE_INSTANCE_VERTEX_BUFFER_SLOT, instanceBuffer);
        this.drawPageRuns(pass);
        pass.end();
    }

    private drawPageRuns(pass: GPURenderPassEncoder): void {
        const instances = this._instances;
        const count = instances.count;
        let runStart = FIRST_INSTANCE;
        for (let instance = runStart + 1; instance <= count; instance++) {
            const runPage = instances.entryAt(runStart).page;
            if (instance < count && instances.entryAt(instance).page === runPage) continue;
            pass.setBindGroup(SPRITE_PAGE_BIND_GROUP, runPage.bindGroup);
            pass.draw(SPRITE_QUAD_VERTICES, instance - runStart, FIRST_VERTEX, runStart);
            runStart = instance;
        }
    }

    private uploadInstances(device: GpuDevice): GPUBuffer {
        const instances = this._instances;
        const capacityBytes = instances.capacity * SPRITE_INSTANCE_FLOATS * FLOAT_BYTES;
        if (this._instanceBuffer === undefined || capacityBytes > this._instanceBufferBytes) {
            this._instanceBuffer?.destroy();
            this._instanceBufferBytes = capacityBytes;
            this._instanceBuffer = device.createBuffer({
                label: "sprite instances",
                size: capacityBytes,
                usage: GPU_BUFFER_USAGE.VERTEX | GPU_BUFFER_USAGE.COPY_DST,
            });
        }
        device.queue.writeBuffer(this._instanceBuffer, 0, asGpuBufferSource(instances.data), 0, instances.count * SPRITE_INSTANCE_FLOATS);
        return this._instanceBuffer;
    }

    private pipelineFor(format: GPUTextureFormat): GPURenderPipeline {
        let pipeline = this._pipelines.get(format);
        if (pipeline !== undefined) return pipeline;
        const device = this._gpu.device;
        const module = this._shaderModule ??= device.createShaderModule({label: SPRITE.name, code: SPRITE.code});
        pipeline = device.createRenderPipeline({
            label: `${SPRITE.name}|${format}`,
            layout: this._pipelineLayout,
            vertex: {module, entryPoint: SPRITE.vertexEntryPoint, buffers: SPRITE_VERTEX_BUFFERS},
            fragment: {module, entryPoint: SPRITE.fragmentEntryPoint, targets: [{format, blend: ALPHA_BLENDING}]},
            primitive: {topology: "triangle-list"},
            depthStencil: {format: DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: NEARER_OR_LATER},
        });
        this._pipelines.set(format, pipeline);
        return pipeline;
    }

    private presentedFrame(): GpuFrame {
        const presenter = this.world.resources.tryGet(PixelPresenterResource)?.presenter;
        return (presenter === undefined ? undefined : gpuFrameOf(presenter)) ?? this._gpu.frame;
    }
}

export const GPU_SPRITE_PASSES: readonly RenderPassCtor[] = [GpuSpritePassSystem];

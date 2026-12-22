import {System} from "../../../engine/core";
import type {SystemCtor} from "../../../engine/core";
import type {RenderPassKind} from "../../../engine/rendering/renderPasses";
import {Camera} from "../../../engine/rendering/camera";
import {LocalToWorld} from "../../../engine/translation";
import {ScreenSize} from "../../../engine/rendering/screenSize";
import {RenderCameraOverride, renderCameraComponents, renderTargetDrawsWorld} from "../../../engine/rendering/renderCameraOverride";
import {Sprite} from "../../../engine/rendering/2d/sprite";
import {SpriteBoundsSystem} from "../../../engine/rendering/2d/spriteBoundsSystem";
import {WorldSpaceRenderBounds} from "../../../engine/rendering/worldSpaceRenderBounds";
import {Vec} from "../../../engine/math/types/vec";
import {WorldViewRect, worldViewRectInto} from "../../../engine/rendering/screenUnits";
import {AABB_STRIDE, AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z, AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z} from "../../../engine/datatypes/aabb";
import {MAT4_FLOATS_SHIFT, MAT4_TRANSLATION_Z} from "../../../engine/math/mat4Layout";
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
    SPRITE_DEPTH_EXTENT,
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

const CAMERA_SPEC = {camera: Camera, screenSize: ScreenSize, localToWorld: LocalToWorld};
const NO_WALKS = 0;
const NOTHING_DRAWN = 0;
const UNTRANSLATED_DEPTH = 0;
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

export class GpuSpritePassSystem extends System {
    public static readonly renderPass: RenderPassKind = "sprites";

    private _cameraQuery = this.createEntityQuery([Camera, ScreenSize, LocalToWorld]);
    private _objectQuery = this.createEntityQuery([Sprite, WorldSpaceRenderBounds]);

    private _boundsToken = WorldSpaceRenderBounds.type();
    private _spriteToken = Sprite.type();
    private _localToWorldToken = LocalToWorld.type();

    private readonly _defaultMeshSettings = new GpuMeshPassSettings();
    private readonly _view = new WorldViewRect();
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

    private _spritesDrawn = NOTHING_DRAWN;
    private _drawCalls = NOTHING_DRAWN;
    private _statsWalk = NO_WALKS;

    public get spritesDrawn(): number {
        this.dropStaleStats();
        return this._spritesDrawn;
    }

    public get drawCalls(): number {
        this.dropStaleStats();
        return this._drawCalls;
    }

    public get atlas(): GpuSpriteAtlas {
        return this._atlas;
    }

    private dropStaleStats(): void {
        if (this._statsWalk === this.groupWalkCount()) return;
        this._spritesDrawn = NOTHING_DRAWN;
        this._drawCalls = NOTHING_DRAWN;
    }

    private groupWalkCount(): number {
        return this.world.tryGetSystem(PixelRenderSystemGroup)?.walkCount ?? NO_WALKS;
    }

    override systemGroup() {
        return PixelRenderSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [GpuSceneSystemGroup];
    }

    protected onCreate() {
        this.requireResourceForUpdate(SpritePixelPassSettings);
        this.requireQueryOrResourceForUpdate(this._cameraQuery, RenderCameraOverride);
        this.requireAnyForUpdate(this._objectQuery);

        this.world.ensureSystemExists(SpriteBoundsSystem);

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
        this._spritesDrawn = NOTHING_DRAWN;
        this._drawCalls = NOTHING_DRAWN;
        this._statsWalk = this.groupWalkCount();
        if (!renderTargetDrawsWorld(this.world)) return;
        const framebuffer = this.world.resources.tryGet(PixelFramebuffer);
        if (framebuffer === undefined || framebuffer.widthPx === EMPTY_SIDE || framebuffer.heightPx === EMPTY_SIDE) return;

        const settings = this.world.resources.get(SpritePixelPassSettings);
        const cameraEntity = renderCameraComponents(this.world, this._cameraQuery, CAMERA_SPEC);
        if (cameraEntity === undefined) return;

        const position = cameraEntity.localToWorld.position;
        const screenSize = cameraEntity.screenSize;
        const view = worldViewRectInto(this._view, Vec.x(position), Vec.y(position), screenSize.x, screenSize.y);
        this._frameNumber++;
        this.collectInstances(view, framebuffer.pixelsPerScreenUnitX, settings.maxDepthFade);
        const meshSettings = this.world.resources.tryGet(GpuMeshPassSettings) ?? this._defaultMeshSettings;
        if (this._instances.count > 0) this.draw(framebuffer, meshSettings.renderScale);
        this._instances.forgetEntriesPastCount();
        this._atlas.evictUnused(this._frameNumber, meshSettings.evictUnusedAfterFrames);
    }

    private collectInstances(view: WorldViewRect, unitPx: number, maxDepthFade: number): void {
        const camXMin = view.xMin, camXMax = view.xMax;
        const camYMin = view.yMin, camYMax = view.yMax;
        const camZMin = -SPRITE_DEPTH_EXTENT, camZMax = SPRITE_DEPTH_EXTENT;
        const instances = this._instances;
        const atlas = this._atlas;
        const frame = this._frameNumber;
        instances.begin();
        let lastDepth = Number.POSITIVE_INFINITY, isBackToFront = true;

        for (const arch of this._objectQuery.archetypes) {
            const boundsCol = arch.getColumn(this._boundsToken);
            const spriteCol = arch.getColumn(this._spriteToken);
            if (boundsCol === undefined || spriteCol === undefined) continue;
            const wb = boundsCol.f32Data;
            if (wb === undefined) continue;

            const l2w = arch.getColumn(this._localToWorldToken)?.f32Data;

            const n = arch.enabledEntityCount;
            for (let row = 0; row < n; row++) {
                const b = row * AABB_STRIDE;
                const xMin = wb[b + AABB_MIN_X], yMin = wb[b + AABB_MIN_Y];
                if (wb[b + AABB_MAX_X] < camXMin || xMin > camXMax) continue;
                if (wb[b + AABB_MAX_Y] < camYMin || yMin > camYMax) continue;
                if (wb[b + AABB_MAX_Z] < camZMin || wb[b + AABB_MIN_Z] > camZMax) continue;

                const sprite = spriteCol.get(row) as Sprite;
                const image = sprite.image;
                if (image === undefined) continue;

                this._spritesDrawn++;
                const opacity = sprite.opacity;
                if (opacity <= NO_OPACITY || image.sizeX === EMPTY_SIDE || image.sizeY === EMPTY_SIDE) continue;
                const depth = l2w !== undefined ? l2w[(row << MAT4_FLOATS_SHIFT) + MAT4_TRANSLATION_Z] : UNTRANSLATED_DEPTH;
                if (depth > lastDepth) isBackToFront = false;
                lastDepth = depth;
                instances.add(
                    atlas.ensure(image, frame),
                    Math.floor((xMin - camXMin) * unitPx),
                    Math.floor((yMin - camYMin) * unitPx),
                    spritePixelsToPx(image.widthUnits, unitPx),
                    spritePixelsToPx(image.heightUnits, unitPx),
                    depth,
                    sprite.tint,
                    opacity,
                    spriteDepthFadeOf(depth, maxDepthFade),
                );
            }
        }
        if (!isBackToFront) instances.sortBackToFront();
        instances.writeAtlasPlacements();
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
            this._drawCalls++;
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

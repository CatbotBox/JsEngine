import {World} from "../../../engine/core";
import type {Entity, EntityManager} from "../../../engine/core";
import {Camera} from "../../../engine/rendering/camera";
import type {RenderPassCtor} from "../../../engine/rendering/renderPasses";
import {MemoryPlatform} from "../../../engine/testing/memoryPlatform";
import {MemoryPixelPresenter} from "../../pixels/memoryPixelPresenter";
import {installGpuBackend} from "../gpuBackend";
import {GpuCanvasPixelPresenter} from "../gpuCanvasPixelPresenter";
import {GpuDeviceResource} from "../gpuDeviceResource";
import {GpuFrame} from "../gpuFrame";
import {repeatedFrameSkipping} from "../gpuRepeatedFrames";
import {GPU_BUFFER_USAGE} from "../gpuTypes";
import {UI_GPU_DRAW_NAME} from "../ui/shaders/uiGpuDrawShader";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice} from "./fakeGpuDevice";
import type {FakeGpuBuffer, FakeRenderPass} from "./fakeGpuDevice";
import {stepGpuWorld} from "./gpuTestWorld";
import {decodedInstances} from "./uiGpuBuilding";
import type {DecodedUiGpuInstance} from "./uiGpuReferenceRaster";

const FORMAT: GPUTextureFormat = "bgra8unorm";
const SIZE = {widthPx: 240, heightPx: 160};
const SETTLE_STEPS = 3;

class RepeatingSurface extends MemoryPixelPresenter {
    public repeats = 0;

    public repeatPresentedFrame(): void {
        this.repeats++;
    }
}

function ignoreScreenUnit(): void {
}

function releaseNothing(): void {
}

export class GpuUiScene {
    public readonly device = new FakeGpuDevice();
    public readonly surface = new RepeatingSurface(SIZE);
    public readonly world = new World({platform: new MemoryPlatform()});
    public readonly entityManager: EntityManager = this.world.entityManager;
    public readonly camera: Entity;
    private readonly _canvas = new FakeCanvas();
    private readonly _context = new FakeCanvasContext(this._canvas, FORMAT);

    public constructor(passes: readonly RenderPassCtor[], skipsRepeatedFrames: boolean = false) {
        const gpu = skipsRepeatedFrames ? this.deviceSkippingRepeats() : new GpuDeviceResource(this.device, new GpuFrame(this.device, this._context, this._canvas, FORMAT));
        installGpuBackend(this.world, gpu, new GpuCanvasPixelPresenter(this.surface, gpu, ignoreScreenUnit), passes);
        this.camera = this.entityManager.createEntity("camera", [new Camera()]);
    }

    public async settle(): Promise<void> {
        await stepGpuWorld(this, SETTLE_STEPS);
    }

    public async presentsOver(frames: number): Promise<number> {
        const before = this._context.currentTextures.length;
        await stepGpuWorld(this, frames);
        return this._context.currentTextures.length - before;
    }

    public uiPasses(): FakeRenderPass[] {
        return this.device.submittedPasses.filter(pass => pass.callsOf("setPipeline").some(call => (call.args[0] as GPUObjectDescriptorBase).label === UI_GPU_DRAW_NAME));
    }

    public uiBuffer(usage: number): FakeGpuBuffer {
        return this.device.buffers.find(buffer => buffer.descriptor.label === UI_GPU_DRAW_NAME && (buffer.descriptor.usage & usage) !== 0)!;
    }

    public drawnInstances(): DecodedUiGpuInstance[] {
        return decodedInstances(this.device.queue.writesTo(this.uiBuffer(GPU_BUFFER_USAGE.STORAGE)).at(-1)!.data as Uint32Array);
    }

    private deviceSkippingRepeats(): GpuDeviceResource {
        const skipping = repeatedFrameSkipping(this.device);
        return new GpuDeviceResource(skipping.device, new GpuFrame(skipping.device, this._context, this._canvas, FORMAT, releaseNothing, skipping.frameRepeats()));
    }
}

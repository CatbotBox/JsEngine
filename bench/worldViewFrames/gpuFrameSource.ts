import type {FrameSize} from "./phases";

const OPAQUE_ALPHA = 1;
const COLOR_PERIOD_FRAMES = 120;
const GREEN_LEVEL = 0.4;
const BLUE_LEVEL = 0.6;

export async function requestGpuDevice(wantedFeatures: readonly GPUFeatureName[] = []): Promise<{device: GPUDevice, format: GPUTextureFormat}> {
    const gpu = (globalThis as {navigator?: {gpu?: GPU}}).navigator?.gpu;
    if (gpu === undefined) throw new Error("navigator.gpu is missing in this worker (no WebGPU)");
    const adapter = await gpu.requestAdapter();
    if (adapter === null) throw new Error("requestAdapter() returned null (no usable GPU adapter)");
    const requiredFeatures = wantedFeatures.filter(feature => adapter.features.has(feature));
    return {device: await adapter.requestDevice({requiredFeatures}), format: gpu.getPreferredCanvasFormat()};
}

export class GpuFrameSource {
    private constructor(private readonly canvas: OffscreenCanvas, private readonly device: GPUDevice, private readonly context: GPUCanvasContext) {
    }

    public static async create(size: FrameSize): Promise<GpuFrameSource> {
        const {device, format} = await requestGpuDevice();
        const canvas = new OffscreenCanvas(size.widthPx, size.heightPx);
        const context = canvas.getContext("webgpu");
        if (context === null) throw new Error("OffscreenCanvas.getContext('webgpu') returned null");
        context.configure({device, format, alphaMode: "opaque"});
        return new GpuFrameSource(canvas, device, context);
    }

    public render(frameIndex: number): void {
        const red = (frameIndex % COLOR_PERIOD_FRAMES) / COLOR_PERIOD_FRAMES;
        const encoder = this.device.createCommandEncoder();
        const pass = encoder.beginRenderPass({
            colorAttachments: [{view: this.context.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store", clearValue: {r: red, g: GREEN_LEVEL, b: BLUE_LEVEL, a: OPAQUE_ALPHA}}],
        });
        pass.end();
        this.device.queue.submit([encoder.finish()]);
    }

    public bitmap(): ImageBitmap {
        return this.canvas.transferToImageBitmap();
    }
}

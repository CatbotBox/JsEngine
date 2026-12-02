import {GPU_TEXTURE_USAGE} from "../../src/backends/gpu/gpuTypes";
import {requestGpuDevice} from "./gpuFrameSource";
import {GpuTimer, TIMESTAMP_FEATURE} from "./gpuTimer";
import type {FrameSize} from "./phases";

const FULL_SCREEN_TRIANGLE_VERTICES = 3;
const FRAME_BIND_GROUP = 0;
const FRAME_BINDING = 0;

const BLIT_SHADER = `
@group(0) @binding(0) var frame: texture_2d<f32>;

@vertex fn vertexMain(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
    let corner = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
    return vec4f(corner * 2.0 - 1.0, 0.0, 1.0);
}

@fragment fn fragmentMain(@builtin(position) position: vec4f) -> @location(0) vec4f {
    return textureLoad(frame, vec2i(position.xy), 0);
}
`;

export interface GpuDrawTiming {
    readonly doneAtMs: number;
    readonly busyMsOrUndefined: number | undefined;
}

export class GpuFrameTarget {
    private constructor(
        private readonly device: GPUDevice, private readonly context: GPUCanvasContext, private readonly texture: GPUTexture,
        private readonly pipeline: GPURenderPipeline, private readonly bindGroup: GPUBindGroup, private readonly size: FrameSize,
        private readonly timerOrUndefined: GpuTimer | undefined,
    ) {
    }

    public static async create(canvas: OffscreenCanvas, size: FrameSize): Promise<GpuFrameTarget> {
        const {device, format} = await requestGpuDevice([TIMESTAMP_FEATURE]);
        canvas.width = size.widthPx;
        canvas.height = size.heightPx;
        const context = canvas.getContext("webgpu");
        if (context === null) throw new Error("the page canvas has no webgpu context");
        context.configure({device, format, alphaMode: "opaque"});
        const texture = device.createTexture({
            size: [size.widthPx, size.heightPx], format: "rgba8unorm",
            usage: GPU_TEXTURE_USAGE.TEXTURE_BINDING | GPU_TEXTURE_USAGE.COPY_DST | GPU_TEXTURE_USAGE.RENDER_ATTACHMENT,
        });
        const module = device.createShaderModule({code: BLIT_SHADER});
        const pipeline = device.createRenderPipeline({
            layout: "auto",
            vertex: {module, entryPoint: "vertexMain"},
            fragment: {module, entryPoint: "fragmentMain", targets: [{format}]},
        });
        const bindGroup = device.createBindGroup({layout: pipeline.getBindGroupLayout(FRAME_BIND_GROUP), entries: [{binding: FRAME_BINDING, resource: texture.createView()}]});
        const timer = device.features.has(TIMESTAMP_FEATURE) ? new GpuTimer(device) : undefined;
        return new GpuFrameTarget(device, context, texture, pipeline, bindGroup, size, timer);
    }

    public draw(bitmap: ImageBitmap): Promise<GpuDrawTiming> {
        const {device, size, timerOrUndefined: timer} = this;
        const view = this.context.getCurrentTexture().createView();
        if (timer !== undefined) {
            const marker = device.createCommandEncoder();
            marker.beginRenderPass({colorAttachments: [{view, loadOp: "load", storeOp: "store"}], timestampWrites: timer.beginWrites()}).end();
            device.queue.submit([marker.finish()]);
        }
        device.queue.copyExternalImageToTexture({source: bitmap}, {texture: this.texture}, [size.widthPx, size.heightPx]);
        const encoder = device.createCommandEncoder();
        const pass = encoder.beginRenderPass({colorAttachments: [{view, loadOp: "load", storeOp: "store"}], timestampWrites: timer?.endWrites()});
        pass.setPipeline(this.pipeline);
        pass.setBindGroup(FRAME_BIND_GROUP, this.bindGroup);
        pass.draw(FULL_SCREEN_TRIANGLE_VERTICES);
        pass.end();
        const readback = timer?.resolveReturningReadback(encoder);
        device.queue.submit([encoder.finish()]);
        const done = device.queue.onSubmittedWorkDone().then(() => performance.now());
        const busy = timer === undefined || readback === undefined ? Promise.resolve(undefined) : timer.elapsedMs(readback);
        return Promise.all([done, busy]).then(([doneAtMs, busyMsOrUndefined]) => ({doneAtMs, busyMsOrUndefined}));
    }

    public dispose(): void {
        this.texture.destroy();
        this.context.unconfigure();
        this.device.destroy();
    }
}

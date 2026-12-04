import type {GpuFrame} from "./gpuFrame";
import {asGpuBufferSource} from "./gpuTypes";
import type {GpuDevice} from "./gpuTypes";
import type {GpuWorldViewFrame} from "./gpuWorldViewFrame";
import {GpuWorldViewTargets} from "./gpuWorldViewTargets";
import {WORLD_VIEW_BIND_GROUP, WORLD_VIEW_QUAD_VERTICES, WORLD_VIEW_RECT_FLOATS, worldViewShader} from "./shaders/worldViewShader";

export interface GpuWorldViewBlit {
    readonly frame: GpuWorldViewFrame;
    readonly pixelScale: number;
    readonly leftPx: number;
    readonly topPx: number;
    readonly visibleLeftPx: number;
    readonly visibleTopPx: number;
    readonly visibleRightPx: number;
    readonly visibleBottomPx: number;
}

export class GpuWorldViewBlits {
    private readonly targets: GpuWorldViewTargets;
    private readonly pipeline: GPURenderPipeline;
    private readonly queued = new Map<object, GpuWorldViewBlit>();
    private readonly rect = new Float32Array(WORLD_VIEW_RECT_FLOATS);

    public constructor(private readonly device: GpuDevice, format: GPUTextureFormat) {
        this.targets = new GpuWorldViewTargets(device);
        const shader = worldViewShader();
        const module = device.createShaderModule({label: shader.name, code: shader.code});
        this.pipeline = device.createRenderPipeline({
            label: shader.name,
            layout: device.createPipelineLayout({label: shader.name, bindGroupLayouts: [this.targets.bindGroupLayout]}),
            vertex: {module, entryPoint: shader.vertexEntryPoint},
            fragment: {module, entryPoint: shader.fragmentEntryPoint, targets: [{format}]},
            primitive: {topology: "triangle-strip"},
        });
    }

    public queue(key: object, blit: GpuWorldViewBlit): void {
        this.queued.set(key, blit);
    }

    public draw(frame: GpuFrame, clearRgb: number, framebufferWidthPx: number, framebufferHeightPx: number): void {
        this.targets.releaseAllBut(this.queued);
        if (this.queued.size === 0 || framebufferWidthPx <= 0 || framebufferHeightPx <= 0) {
            this.queued.clear();
            return;
        }
        const pass = frame.beginUnderlay(clearRgb, framebufferWidthPx, framebufferHeightPx);
        const canvasWidthPx = frame.canvasWidthPx, canvasHeightPx = frame.canvasHeightPx;
        const scaleX = canvasWidthPx / framebufferWidthPx, scaleY = canvasHeightPx / framebufferHeightPx;
        pass.setPipeline(this.pipeline);
        for (const [key, blit] of this.queued) {
            const left = Math.max(0, Math.round(blit.visibleLeftPx * scaleX)), top = Math.max(0, Math.round(blit.visibleTopPx * scaleY));
            const right = Math.min(canvasWidthPx, Math.round(blit.visibleRightPx * scaleX)), bottom = Math.min(canvasHeightPx, Math.round(blit.visibleBottomPx * scaleY));
            if (left >= right || top >= bottom) continue;
            const target = this.targets.showing(key, blit.frame);
            this.rect.set([blit.leftPx * scaleX, blit.topPx * scaleY, blit.frame.widthPx * blit.pixelScale * scaleX, blit.frame.heightPx * blit.pixelScale * scaleY, canvasWidthPx, canvasHeightPx]);
            this.device.queue.writeBuffer(target.uniforms, 0, asGpuBufferSource(this.rect));
            pass.setBindGroup(WORLD_VIEW_BIND_GROUP, target.bindGroup);
            pass.setScissorRect(left, top, right - left, bottom - top);
            pass.draw(WORLD_VIEW_QUAD_VERTICES);
        }
        pass.end();
        this.queued.clear();
    }

    public dispose(): void {
        this.targets.dispose();
        this.queued.clear();
    }
}

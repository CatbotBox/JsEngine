import {GPU_BUFFER_USAGE, GPU_TEXTURE_USAGE} from "./gpuTypes";
import type {GpuDevice} from "./gpuTypes";
import type {GpuWorldViewFrame} from "./gpuWorldViewFrame";
import {FLOAT_BYTES} from "./gpuLightPacking";
import {WORLD_VIEW_NAME, WORLD_VIEW_RECT_BINDING, WORLD_VIEW_RECT_FLOATS, WORLD_VIEW_TEXTURE_BINDING, worldViewBindGroupLayout} from "./shaders/worldViewShader";

const FRAME_TEXTURE_FORMAT: GPUTextureFormat = "rgba8unorm";

export interface GpuWorldViewTarget {
    readonly texture: GPUTexture;
    readonly widthPx: number;
    readonly heightPx: number;
    readonly uniforms: GPUBuffer;
    readonly bindGroup: GPUBindGroup;
    shownFrame: GpuWorldViewFrame | undefined;
}

export class GpuWorldViewTargets {
    public readonly bindGroupLayout: GPUBindGroupLayout;
    private readonly targets = new Map<object, GpuWorldViewTarget>();

    public constructor(private readonly device: GpuDevice) {
        this.bindGroupLayout = device.createBindGroupLayout(worldViewBindGroupLayout());
    }

    public showing(key: object, frame: GpuWorldViewFrame): GpuWorldViewTarget {
        const bitmap = frame.bitmap;
        let target = this.targets.get(key);
        if (target !== undefined && (target.widthPx !== bitmap.width || target.heightPx !== bitmap.height)) {
            this.release(key, target);
            target = undefined;
        }
        if (target === undefined) this.targets.set(key, target = this.created(bitmap.width, bitmap.height));
        if (target.shownFrame !== frame) {
            this.device.queue.copyExternalImageToTexture({source: bitmap}, {texture: target.texture}, {width: bitmap.width, height: bitmap.height});
            target.shownFrame = frame;
        }
        return target;
    }

    public releaseAllBut(keys: ReadonlyMap<object, unknown>): void {
        for (const [key, target] of this.targets) if (!keys.has(key)) this.release(key, target);
    }

    public dispose(): void {
        for (const [key, target] of this.targets) this.release(key, target);
    }

    private created(widthPx: number, heightPx: number): GpuWorldViewTarget {
        const device = this.device;
        const texture = device.createTexture({
            label: WORLD_VIEW_NAME,
            size: {width: widthPx, height: heightPx},
            format: FRAME_TEXTURE_FORMAT,
            usage: GPU_TEXTURE_USAGE.TEXTURE_BINDING | GPU_TEXTURE_USAGE.COPY_DST | GPU_TEXTURE_USAGE.RENDER_ATTACHMENT,
        });
        const uniforms = device.createBuffer({label: WORLD_VIEW_NAME, size: WORLD_VIEW_RECT_FLOATS * FLOAT_BYTES, usage: GPU_BUFFER_USAGE.UNIFORM | GPU_BUFFER_USAGE.COPY_DST});
        const bindGroup = device.createBindGroup({
            label: WORLD_VIEW_NAME,
            layout: this.bindGroupLayout,
            entries: [
                {binding: WORLD_VIEW_TEXTURE_BINDING, resource: texture.createView()},
                {binding: WORLD_VIEW_RECT_BINDING, resource: {buffer: uniforms}},
            ],
        });
        return {texture, widthPx, heightPx, uniforms, bindGroup, shownFrame: undefined};
    }

    private release(key: object, target: GpuWorldViewTarget): void {
        target.texture.destroy();
        target.uniforms.destroy();
        this.targets.delete(key);
    }
}

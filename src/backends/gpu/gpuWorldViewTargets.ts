import {GPU_TEXTURE_USAGE} from "./gpuTypes";
import type {GpuDevice} from "./gpuTypes";
import type {GpuWorldViewFrame} from "./gpuWorldViewFrame";
import {WORLD_VIEW_NAME} from "./shaders/worldViewShader";

const FRAME_TEXTURE_FORMAT: GPUTextureFormat = "rgba8unorm";

export interface GpuWorldViewBinder<Binding> {
    bind(texture: GPUTexture): Binding;
    unbind(binding: Binding): void;
}

export interface GpuWorldViewTarget<Binding> {
    readonly texture: GPUTexture;
    readonly widthPx: number;
    readonly heightPx: number;
    readonly binding: Binding;
    shownFrame: GpuWorldViewFrame | undefined;
}

export interface GpuWorldViewKeys {
    has(key: object): boolean;
}

export class GpuWorldViewTargets<Binding> {
    private readonly targets = new Map<object, GpuWorldViewTarget<Binding>>();

    public constructor(private readonly device: GpuDevice, private readonly binder: GpuWorldViewBinder<Binding>) {
    }

    public showing(key: object, frame: GpuWorldViewFrame): GpuWorldViewTarget<Binding> {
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

    public releaseAllBut(keys: GpuWorldViewKeys): void {
        for (const [key, target] of this.targets) if (!keys.has(key)) this.release(key, target);
    }

    public dispose(): void {
        for (const [key, target] of this.targets) this.release(key, target);
    }

    private created(widthPx: number, heightPx: number): GpuWorldViewTarget<Binding> {
        const texture = this.device.createTexture({
            label: WORLD_VIEW_NAME,
            size: {width: widthPx, height: heightPx},
            format: FRAME_TEXTURE_FORMAT,
            usage: GPU_TEXTURE_USAGE.TEXTURE_BINDING | GPU_TEXTURE_USAGE.COPY_DST | GPU_TEXTURE_USAGE.RENDER_ATTACHMENT,
        });
        return {texture, widthPx, heightPx, binding: this.binder.bind(texture), shownFrame: undefined};
    }

    private release(key: object, target: GpuWorldViewTarget<Binding>): void {
        target.texture.destroy();
        this.binder.unbind(target.binding);
        this.targets.delete(key);
    }
}

import {RGBA_BYTES_PER_PIXEL} from "../pixels/pixelFrame";
import type {HostedPicture} from "../../engine/hostedWorlds/hostedPictureFrames";
import {asGpuBufferSource, GPU_BUFFER_USAGE, GPU_TEXTURE_USAGE} from "./gpuTypes";
import type {GpuDevice} from "./gpuTypes";
import type {GpuDrawnPicture, GpuWorldViewFrame} from "./gpuWorldViewFrame";

export const WORLD_VIEW_NAME = "world view";

const FRAME_TEXTURE_FORMAT: GPUTextureFormat = "rgba8unorm";
const DRAWING_NUMBER_NAME = "world view drawing";
const BUFFER_START = 0;

export interface GpuWorldViewBinder<Binding> {
    bind(texture: GPUTexture): Binding;
    unbind(binding: Binding): void;
}

export interface GpuWorldViewTarget<Binding> {
    readonly texture: GPUTexture;
    readonly widthPx: number;
    readonly heightPx: number;
    readonly binding: Binding;
    readonly drawingNumber: GPUBuffer | undefined;
    shownFrame: GpuWorldViewFrame | undefined;
}

export interface GpuWorldViewKeys {
    has(key: object): boolean;
}

export class GpuWorldViewTargets<Binding> {
    private readonly targets = new Map<object, GpuWorldViewTarget<Binding>>();
    private readonly _drawing = new Uint32Array(1);

    public constructor(private readonly device: GpuDevice, private readonly binder: GpuWorldViewBinder<Binding>) {
    }

    public showing(key: object, frame: GpuWorldViewFrame): GpuWorldViewTarget<Binding> {
        const bitmap = frame.bitmap;
        if ("texture" in bitmap) return this.showingDrawn(key, bitmap);
        let target = this.targets.get(key);
        if (target !== undefined && (target.drawingNumber !== undefined || target.widthPx !== bitmap.width || target.heightPx !== bitmap.height)) {
            this.release(key, target);
            target = undefined;
        }
        if (target === undefined) this.targets.set(key, target = this.created(bitmap.width, bitmap.height));
        if (target.shownFrame !== frame) {
            this.upload(bitmap, target.texture);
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

    private showingDrawn(key: object, {texture, width, height, drawing}: GpuDrawnPicture): GpuWorldViewTarget<Binding> {
        let target = this.targets.get(key);
        if (target !== undefined && target.texture !== texture) {
            this.release(key, target);
            target = undefined;
        }
        const drawingNumber = target?.drawingNumber ?? this.device.createBuffer({label: DRAWING_NUMBER_NAME, size: Uint32Array.BYTES_PER_ELEMENT, usage: GPU_BUFFER_USAGE.UNIFORM | GPU_BUFFER_USAGE.COPY_DST});
        if (target === undefined) this.targets.set(key, target = {texture, widthPx: width, heightPx: height, binding: this.binder.bind(texture), drawingNumber, shownFrame: undefined});
        this._drawing[0] = drawing;
        this.device.queue.writeBuffer(drawingNumber, BUFFER_START, this._drawing);
        return target;
    }

    private upload(bitmap: ImageBitmap | HostedPicture, texture: GPUTexture): void {
        const {width, height} = bitmap, size = {width, height}, {queue} = this.device;
        if ("rgba" in bitmap) queue.writeTexture({texture}, asGpuBufferSource(bitmap.rgba), {bytesPerRow: width * RGBA_BYTES_PER_PIXEL, rowsPerImage: height}, size);
        else queue.copyExternalImageToTexture({source: bitmap}, {texture}, size);
    }

    private created(widthPx: number, heightPx: number): GpuWorldViewTarget<Binding> {
        const texture = this.device.createTexture({
            label: WORLD_VIEW_NAME,
            size: {width: widthPx, height: heightPx},
            format: FRAME_TEXTURE_FORMAT,
            usage: GPU_TEXTURE_USAGE.TEXTURE_BINDING | GPU_TEXTURE_USAGE.COPY_DST | GPU_TEXTURE_USAGE.RENDER_ATTACHMENT,
        });
        return {texture, widthPx, heightPx, binding: this.binder.bind(texture), drawingNumber: undefined, shownFrame: undefined};
    }

    private release(key: object, target: GpuWorldViewTarget<Binding>): void {
        if (target.drawingNumber === undefined) target.texture.destroy();
        else target.drawingNumber.destroy();
        this.binder.unbind(target.binding);
        this.targets.delete(key);
    }
}

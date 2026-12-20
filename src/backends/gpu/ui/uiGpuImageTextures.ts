import {RGBA_BYTES_PER_PIXEL} from "../../pixels/pixelFrame";
import {asGpuBufferSource, GPU_TEXTURE_USAGE} from "../gpuTypes";
import type {GpuDevice} from "../gpuTypes";
import {UI_GPU_IMAGE_TEXTURE_BINDING, UI_GPU_TEXTURE_NAME} from "./shaders/uiGpuDrawShader";
import type {UiGpuTextureSource} from "./uiGpuBatches";

const BYTES_PER_MEBIBYTE = 1024 * 1024;
const BUDGET_MEBIBYTES = 16;
const NO_BYTES = 0;
const NONE = 0;
const NO_SIDE_PX = 0;
const BLANK_SIDE_PX = 1;
const NEVER_USED = -1;
const FIRST_FRAME = 0;

export const UI_GPU_TEXTURE_BUDGET_BYTES = BUDGET_MEBIBYTES * BYTES_PER_MEBIBYTE;
export const UI_GPU_IMAGE_TEXTURE_FORMAT: GPUTextureFormat = "rgba8unorm";

function bytesOf(source: UiGpuTextureSource): number {
    return source.sizeX * source.sizeY * RGBA_BYTES_PER_PIXEL;
}

class UiGpuImageTexture {
    public texture: GPUTexture | undefined;
    public bindGroup: GPUBindGroup | undefined;
    public sizeX = NO_SIDE_PX;
    public sizeY = NO_SIDE_PX;
    public bytes = NO_BYTES;
    public rgba: Uint8Array | undefined;
    public version: number | undefined;
    public usedInFrame = NEVER_USED;

    public holds(source: UiGpuTextureSource): boolean {
        return this.rgba === source.rgba && this.version === source.version;
    }

    public fits(source: UiGpuTextureSource): boolean {
        return this.sizeX === source.sizeX && this.sizeY === source.sizeY;
    }
}

export class UiGpuImageTextures {
    public uploads = NONE;
    public uploadedBytes = NO_BYTES;
    public evictions = NONE;
    private _residentBytes = NO_BYTES;
    private _frame = FIRST_FRAME;
    private readonly _textures = new WeakMap<UiGpuTextureSource, UiGpuImageTexture>();
    private readonly _byLastUse = new Set<UiGpuImageTexture>();
    private readonly _blank: UiGpuTextureSource = {sizeX: BLANK_SIDE_PX, sizeY: BLANK_SIDE_PX, rgba: new Uint8Array(RGBA_BYTES_PER_PIXEL)};

    public constructor(private readonly device: GpuDevice, private readonly layout: GPUBindGroupLayout, private readonly budgetBytes: number = UI_GPU_TEXTURE_BUDGET_BYTES) {
    }

    public get residentBytes(): number {
        return this._residentBytes;
    }

    public get residentCount(): number {
        return this._byLastUse.size;
    }

    public beginFrame(): void {
        this._frame++;
    }

    public bindGroupOf(sourceOrNone: UiGpuTextureSource | undefined): GPUBindGroup {
        const source = sourceOrNone ?? this._blank;
        let texture = this._textures.get(source);
        if (texture === undefined) this._textures.set(source, texture = new UiGpuImageTexture());
        const bindGroup = texture.bindGroup !== undefined && texture.fits(source) ? texture.bindGroup : this.create(texture, source);
        if (!texture.holds(source)) this.upload(texture, source);
        texture.usedInFrame = this._frame;
        this._byLastUse.delete(texture);
        this._byLastUse.add(texture);
        return bindGroup;
    }

    public endFrame(): void {
        for (const texture of this._byLastUse) {
            if (this._residentBytes <= this.budgetBytes || texture.usedInFrame === this._frame) return;
            this.evict(texture);
            this.evictions++;
        }
    }

    public dispose(): void {
        for (const texture of this._byLastUse) this.evict(texture);
    }

    private create(texture: UiGpuImageTexture, source: UiGpuTextureSource): GPUBindGroup {
        this.evict(texture);
        const created = this.device.createTexture({
            label: UI_GPU_TEXTURE_NAME,
            size: {width: source.sizeX, height: source.sizeY},
            format: UI_GPU_IMAGE_TEXTURE_FORMAT,
            usage: GPU_TEXTURE_USAGE.TEXTURE_BINDING | GPU_TEXTURE_USAGE.COPY_DST,
        });
        texture.texture = created;
        texture.sizeX = source.sizeX;
        texture.sizeY = source.sizeY;
        texture.bytes = bytesOf(source);
        this._residentBytes += texture.bytes;
        return texture.bindGroup = this.device.createBindGroup({
            label: UI_GPU_TEXTURE_NAME,
            layout: this.layout,
            entries: [{binding: UI_GPU_IMAGE_TEXTURE_BINDING, resource: created.createView()}],
        });
    }

    private upload(texture: UiGpuImageTexture, source: UiGpuTextureSource): void {
        if (texture.texture === undefined) return;
        this.device.queue.writeTexture(
            {texture: texture.texture},
            asGpuBufferSource(source.rgba),
            {bytesPerRow: source.sizeX * RGBA_BYTES_PER_PIXEL, rowsPerImage: source.sizeY},
            {width: source.sizeX, height: source.sizeY},
        );
        texture.rgba = source.rgba;
        texture.version = source.version;
        this.uploads++;
        this.uploadedBytes += texture.bytes;
    }

    private evict(texture: UiGpuImageTexture): void {
        if (texture.texture === undefined) return;
        texture.texture.destroy();
        texture.texture = undefined;
        texture.bindGroup = undefined;
        texture.rgba = undefined;
        texture.version = undefined;
        this._residentBytes -= texture.bytes;
        texture.bytes = NO_BYTES;
        this._byLastUse.delete(texture);
    }
}

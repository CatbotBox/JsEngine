import type {UiGpuWorldViewTexture} from "./uiGpuWorldViewTextures";

export const UI_GPU_TEXTURE_MAX_SIDE_PX = 8192;

export interface UiGpuTextureSource {
    readonly sizeX: number;
    readonly sizeY: number;
    readonly rgba: Uint8Array;
    readonly version?: number;
}

export type UiGpuBatchTexture = UiGpuTextureSource | UiGpuWorldViewTexture;

const FIRST_INSTANCE = 0;
const FIRST_BATCH = 0;
const NEXT_BATCH = 1;
const NO_TEXTURE: UiGpuBatchTexture | undefined = undefined;

export function fitsUiGpuTexture(widthPx: number, heightPx: number): boolean {
    return widthPx > 0 && heightPx > 0 && widthPx <= UI_GPU_TEXTURE_MAX_SIDE_PX && heightPx <= UI_GPU_TEXTURE_MAX_SIDE_PX;
}

export class UiGpuBatches {
    private readonly _firstInstances: number[] = [FIRST_INSTANCE];
    private readonly _textures: (UiGpuBatchTexture | undefined)[] = [NO_TEXTURE];

    public get count(): number {
        return this._firstInstances.length;
    }

    public clear(): void {
        this._firstInstances.length = NEXT_BATCH;
        this._textures.length = NEXT_BATCH;
        this._firstInstances[FIRST_BATCH] = FIRST_INSTANCE;
        this._textures[FIRST_BATCH] = NO_TEXTURE;
    }

    public bind(texture: UiGpuBatchTexture, instance: number): void {
        const last = this._textures.length - NEXT_BATCH, bound = this._textures[last];
        if (bound === texture) return;
        if (bound === NO_TEXTURE) {
            this._textures[last] = texture;
            return;
        }
        this._firstInstances.push(instance);
        this._textures.push(texture);
    }

    public firstInstanceOf(batch: number): number {
        return this._firstInstances[batch];
    }

    public endOf(batch: number, instanceCount: number): number {
        return batch + NEXT_BATCH < this._firstInstances.length ? this._firstInstances[batch + NEXT_BATCH] : instanceCount;
    }

    public textureOf(batch: number): UiGpuBatchTexture | undefined {
        return this._textures[batch];
    }
}

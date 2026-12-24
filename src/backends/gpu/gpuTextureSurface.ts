import {GPU_TEXTURE_USAGE} from "./gpuTypes";
import type {GpuCanvasContext, GpuCanvasSurface, GpuDevice} from "./gpuTypes";
import type {GpuDrawnPicture} from "./gpuWorldViewFrame";

export const SHARED_TEXTURE_LABEL = "hosted world";

const UNSIZED_PX = 0;
const NO_USERS = 0;

export interface HeldPicture {
    readonly picture: GpuDrawnPicture;

    release(): void;
}

class SharedTexture {
    private _users = NO_USERS;

    public constructor(public readonly texture: GPUTexture, public readonly width: number, public readonly height: number) {
    }

    public hold(): () => void {
        this._users++;
        let isHeld = true;
        return () => {
            if (!isHeld) return;
            isHeld = false;
            if (--this._users === NO_USERS) this.texture.destroy();
        };
    }
}

interface DrawnTexture {
    readonly shared: SharedTexture;
    readonly release: () => void;
}

export class GpuTextureSurface implements GpuCanvasSurface, GpuCanvasContext {
    public width = UNSIZED_PX;
    public height = UNSIZED_PX;
    private _drawn: DrawnTexture | undefined;
    private _drawings = 0;

    public constructor(private readonly device: GpuDevice, private readonly format: GPUTextureFormat) {
    }

    public getCurrentTexture(): GPUTexture {
        return this.sharedTexture().texture;
    }

    public hold(): HeldPicture {
        const shared = this.sharedTexture(), {texture, width, height} = shared;
        return {picture: {texture, width, height, drawing: ++this._drawings}, release: shared.hold()};
    }

    public dispose(): void {
        this._drawn?.release();
        this._drawn = undefined;
    }

    private sharedTexture(): SharedTexture {
        const {width, height, _drawn: drawn} = this;
        if (drawn !== undefined && drawn.shared.width === width && drawn.shared.height === height) return drawn.shared;
        this.dispose();
        const texture = this.device.createTexture({
            label: SHARED_TEXTURE_LABEL,
            size: {width, height},
            format: this.format,
            usage: GPU_TEXTURE_USAGE.RENDER_ATTACHMENT | GPU_TEXTURE_USAGE.TEXTURE_BINDING,
        });
        const shared = new SharedTexture(texture, width, height);
        this._drawn = {shared, release: shared.hold()};
        return shared;
    }
}

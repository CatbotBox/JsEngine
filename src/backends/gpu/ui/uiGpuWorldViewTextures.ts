import type {GpuDevice} from "../gpuTypes";
import type {GpuWorldViewFrame} from "../gpuWorldViewFrame";
import {GpuWorldViewTargets} from "../gpuWorldViewTargets";
import type {GpuWorldViewBinder} from "../gpuWorldViewTargets";
import {UI_GPU_IMAGE_TEXTURE_BINDING} from "./shaders/uiGpuDrawShader";
import type {UiGpuBoundTexture, UiGpuTextureBinder, UiGpuTextureBinders} from "./uiGpuBatches";

export const UI_GPU_WORLD_VIEW_NAME = "ui world view";

function worldViewTexturesOf(device: GpuDevice, layout: GPUBindGroupLayout): UiGpuWorldViewTextures {
    return new UiGpuWorldViewTextures(device, layout);
}

export class UiGpuWorldViewTexture implements UiGpuBoundTexture {
    public constructor(public readonly view: object, public readonly frame: GpuWorldViewFrame) {
    }

    public bindGroupIn(binders: UiGpuTextureBinders): GPUBindGroup {
        return binders.binderOf(worldViewTexturesOf).bindGroupOf(this);
    }
}

export class UiGpuWorldViewTextures implements GpuWorldViewBinder<GPUBindGroup>, UiGpuTextureBinder {
    private readonly _targets: GpuWorldViewTargets<GPUBindGroup>;
    private readonly _shown = new Set<object>();

    public constructor(private readonly device: GpuDevice, private readonly layout: GPUBindGroupLayout) {
        this._targets = new GpuWorldViewTargets(device, this);
    }

    public bind(texture: GPUTexture): GPUBindGroup {
        return this.device.createBindGroup({
            label: UI_GPU_WORLD_VIEW_NAME,
            layout: this.layout,
            entries: [{binding: UI_GPU_IMAGE_TEXTURE_BINDING, resource: texture.createView()}],
        });
    }

    public unbind(): void {
    }

    public beginFrame(): void {
        this._shown.clear();
    }

    public bindGroupOf(texture: UiGpuWorldViewTexture): GPUBindGroup {
        this._shown.add(texture.view);
        return this._targets.showing(texture.view, texture.frame).binding;
    }

    public endFrame(): void {
        this._targets.releaseAllBut(this._shown);
    }

    public dispose(): void {
        this._targets.dispose();
        this._shown.clear();
    }
}

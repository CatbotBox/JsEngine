import {System} from "../../engine/core";
import type {SystemCtor} from "../../engine/core";
import {RenderCameraOverride} from "../../engine/rendering/renderCameraOverride";
import type {RenderPassKind} from "../../engine/rendering/renderPasses";
import {UiContentDrawers} from "../../engine/ui/node/uiContentDrawers";
import {UiWorldView} from "../../engine/ui/node/uiWorldView";
import {UiWorldViewDrawer} from "../../engine/ui/node/uiWorldViewDrawer";
import {PixelFramebuffer} from "../pixels/pixelFramebuffer";
import {PixelPresenterResource} from "../pixels/pixelPresenterResource";
import {backgroundColorOf, PixelRenderSettings} from "../pixels/pixelRenderSettings";
import {PixelRenderSystemGroup} from "../pixels/pixelRenderSystemGroup";
import {UiPixelPassSystem} from "../pixels/uiPixelPassSystem";
import {gpuFrameOf} from "./gpuCanvasPixelPresenter";
import {GpuDeviceResource} from "./gpuDeviceResource";
import type {GpuFrame} from "./gpuFrame";
import {GpuWorldViewBlits} from "./gpuWorldViewBlits";
import {UiWorldViewGpuPainter} from "./uiWorldViewGpuPainter";

export class UiWorldViewGpuPassSystem extends System {
    public static readonly renderPass: RenderPassKind = "worldViews";

    private readonly _views = this.createEntityQuery([UiWorldView]);
    private readonly _drawer = new UiWorldViewDrawer(this, (view, drawer) => new UiWorldViewGpuPainter(view, drawer, this.blits()));
    private _gpu!: GpuDeviceResource;
    private _blits: GpuWorldViewBlits | undefined;

    override systemGroup() {
        return PixelRenderSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiPixelPassSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._views);
        this._gpu = GpuDeviceResource.deviceOf(this.world);
        this.world.resources.getOrCreate(UiContentDrawers).add(this._drawer);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiContentDrawers)?.remove(this._drawer);
        this._blits?.dispose();
    }

    onUpdate() {
        const resources = this.world.resources;
        if (resources.tryGet(RenderCameraOverride)?.uiEnabled === false) return;
        this._drawer.hideUnpainted();
        const framebuffer = resources.tryGet(PixelFramebuffer);
        if (framebuffer === undefined || this._blits === undefined) return;
        this._blits.draw(this.presentedFrame(), backgroundColorOf(resources.tryGet(PixelRenderSettings)), framebuffer.widthPx, framebuffer.heightPx);
    }

    private blits(): GpuWorldViewBlits {
        return this._blits ??= new GpuWorldViewBlits(this._gpu.device, this._gpu.format);
    }

    private presentedFrame(): GpuFrame {
        const presenter = this.world.resources.tryGet(PixelPresenterResource)?.presenter;
        return (presenter === undefined ? undefined : gpuFrameOf(presenter)) ?? this._gpu.frame;
    }
}

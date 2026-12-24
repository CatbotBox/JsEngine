import type {RenderPassCtor, RenderPassKind} from "../../../engine/rendering/renderPasses";
import {Camera} from "../../../engine/rendering/camera";
import {LocalToWorld} from "../../../engine/translation";
import {RenderCameraOverride, renderCameraComponents} from "../../../engine/rendering/renderCameraOverride";
import {FieldOfView} from "../../../engine/rendering/3d/fieldOfView";
import {SoftwareMeshPassSystem} from "../../../engine/rendering/3d/software/softwareMeshPassSystem";
import {PixelFramebuffer} from "../pixelFramebuffer";
import {PixelRenderSystemGroup} from "../pixelRenderSystemGroup";
import {MeshPixelPassSettings} from "./meshPixelPassSettings";
import {PixelResolveTarget} from "./pixelResolveTarget";
import {UiPixelPassSystem} from "../uiPixelPassSystem";
import type {System, SystemCtor} from "../../../engine/core/system";

const SQUARE_PIXEL_HEIGHT_PER_WIDTH = 1;
const CAMERA_SPEC = {camera: Camera, localToWorld: LocalToWorld, fov: FieldOfView};

export class MeshPixelPassSystem extends SoftwareMeshPassSystem {
    public static readonly renderPass: RenderPassKind = "meshes";

    protected override readonly cameraQuery = this.createEntityQuery([Camera, LocalToWorld, FieldOfView]);
    private _resolveTarget = new PixelResolveTarget();

    override systemGroup() {
        return PixelRenderSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiPixelPassSystem];
    }

    protected override onCreate() {
        super.onCreate();
        this.requireResourceForUpdate(MeshPixelPassSettings);
        this.requireQueryOrResourceForUpdate(this.cameraQuery, RenderCameraOverride);
    }

    protected override passSettings(): MeshPixelPassSettings | undefined {
        return this.world.resources.tryGet(MeshPixelPassSettings);
    }

    protected override rasterPixelHeightPerWidth(): number {
        return SQUARE_PIXEL_HEIGHT_PER_WIDTH;
    }

    protected override draw(): void {
        const settings = this.world.resources.get(MeshPixelPassSettings);
        const camera = renderCameraComponents(this.world, this.cameraQuery, CAMERA_SPEC);
        if (camera === undefined) return;

        const framebuffer = this.world.resources.tryGet(PixelFramebuffer);
        if (!framebuffer) return;

        const framebufferPixelsPerRasterPixel = settings.resolvedFramebufferPixelsPerRasterPixel(framebuffer.widthPx, framebuffer.heightPx);
        this._resolveTarget.begin(framebuffer, framebufferPixelsPerRasterPixel);
        // ceil: a partial block at the right/bottom edge still covers the framebuffer's last pixels (the resolve clips it).
        const width = Math.ceil(framebuffer.widthPx / framebufferPixelsPerRasterPixel), height = Math.ceil(framebuffer.heightPx / framebufferPixelsPerRasterPixel);
        this.drawScene(camera, settings, settings.lodTrianglesPerPixel, this._resolveTarget, width, height, this.rasterPixelHeightPerWidth());
    }
}

export const PIXELS_MESH_PASSES: readonly RenderPassCtor[] = [MeshPixelPassSystem];

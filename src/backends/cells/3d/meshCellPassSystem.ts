import type {RenderPassCtor, RenderPassKind} from "../../../engine/rendering/renderPasses";
import {Camera} from "../../../engine/rendering/camera";
import {CellGrid} from "../cellGrid";
import {LocalToWorld} from "../../../engine/translation";
import {ScreenSize} from "../../../engine/rendering/screenSize";
import {RenderCameraOverride, renderCameraComponents, renderCameraEntity} from "../../../engine/rendering/renderCameraOverride";
import {CellRenderSystemGroup} from "../cellRenderSystemGroup";
import {FieldOfView} from "../../../engine/rendering/3d/fieldOfView";
import {CellAspectRatio, DEFAULT_CELL_HEIGHT_PER_WIDTH} from "../cellAspectRatio";
import {SoftwareMeshPassSystem} from "../../../engine/rendering/3d/software/softwareMeshPassSystem";
import {CellResolveTarget} from "./cellResolveTarget";
import {MeshCellPassSettings} from "./meshCellPassSettings";
import {UiCellPassSystem} from "../uiCellPassSystem";
import type {Entity} from "../../../engine/core";
import {ComponentLookup} from "../../../engine/core/componentLookup";
import type {System, SystemCtor} from "../../../engine/core/system";

const CAMERA_SPEC = {
    camera: Camera,
    screenSize: ScreenSize,
    localToWorld: LocalToWorld,
    fov: FieldOfView,
};
const READ_ONLY = true;

export class MeshCellPassSystem extends SoftwareMeshPassSystem {
    public static readonly renderPass: RenderPassKind = "meshes";

    protected override readonly cameraQuery = this.createEntityQuery([Camera, ScreenSize, LocalToWorld, FieldOfView]);
    private readonly _cellAspectRatios = new ComponentLookup(this, CellAspectRatio);
    private _resolveTarget = new CellResolveTarget();

    override systemGroup() {
        return CellRenderSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiCellPassSystem];
    }

    protected override onCreate() {
        super.onCreate();
        this.requireResourceForUpdate(MeshCellPassSettings);
        this.requireQueryOrResourceForUpdate(this.cameraQuery, RenderCameraOverride);
    }

    protected override passSettings(): MeshCellPassSettings | undefined {
        return this.world.resources.tryGet(MeshCellPassSettings);
    }

    protected override rasterPixelHeightPerWidth(camera: Entity): number {
        return this._cellAspectRatios.tryGetComponent(camera, READ_ONLY)?.value ?? DEFAULT_CELL_HEIGHT_PER_WIDTH;
    }

    protected override draw(): void {
        const settings = this.world.resources.get(MeshCellPassSettings);
        const camera = renderCameraComponents(this.world, this.cameraQuery, CAMERA_SPEC), cameraEntity = renderCameraEntity(this.world, this.cameraQuery);
        if (camera === undefined || cameraEntity === undefined) return;

        const dualScreenBuffer = this.world.resources.tryGet(CellGrid);
        if (!dualScreenBuffer) return;

        this._resolveTarget.begin(dualScreenBuffer.screenBuffer, settings);
        const {x: columns, y: rows} = camera.screenSize;
        this.drawScene(camera, settings, settings.lodTrianglesPerCell, this._resolveTarget, columns | 0, rows | 0, this.rasterPixelHeightPerWidth(cameraEntity));
    }
}

export const CELLS_MESH_PASSES: readonly RenderPassCtor[] = [MeshCellPassSystem];

import type {RenderPassCtor, RenderPassKind} from "../../../engine/rendering/renderPasses";
import {Camera} from "../../../engine/rendering/camera";
import {CellGrid} from "../cellGrid";
import {LocalToWorld} from "../../../engine/translation";
import {ScreenSize} from "../../../engine/rendering/screenSize";
import {cameraComponentsOf, RenderCameraOverride, renderCameraComponents, renderCameraEntity} from "../../../engine/rendering/renderCameraOverride";
import {CellRenderSystemGroup} from "../cellRenderSystemGroup";
import {FieldOfView} from "../../../engine/rendering/3d/fieldOfView";
import {CellAspectRatio, DEFAULT_CELL_HEIGHT_PER_WIDTH} from "../cellAspectRatio";
import {SoftwareMeshPassSystem} from "../../../engine/rendering/3d/software/softwareMeshPassSystem";
import {CellResolveTarget} from "./cellResolveTarget";
import {MeshCellPassSettings} from "./meshCellPassSettings";
import {UiCellPassSystem} from "../uiCellPassSystem";
import type {System, SystemCtor} from "../../../engine/core/system";

const CAMERA_SPEC = {
    camera: Camera,
    screenSize: ScreenSize,
    localToWorld: LocalToWorld,
    fov: FieldOfView,
};
const CELL_RATIO_SPEC = {cellAspectRatio: CellAspectRatio};

export class MeshCellPassSystem extends SoftwareMeshPassSystem {
    public static readonly renderPass: RenderPassKind = "meshes";

    private _cameraQuery = this.createEntityQuery([Camera, ScreenSize, LocalToWorld, FieldOfView]);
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
        this.requireQueryOrResourceForUpdate(this._cameraQuery, RenderCameraOverride);
    }

    protected override draw(): void {
        const settings = this.world.resources.get(MeshCellPassSettings);
        const camera = renderCameraComponents(this.world, this._cameraQuery, CAMERA_SPEC);
        if (camera === undefined) return;

        const dualScreenBuffer = this.world.resources.tryGet(CellGrid);
        if (!dualScreenBuffer) return;

        this._resolveTarget.begin(dualScreenBuffer.screenBuffer, settings);
        const {x: columns, y: rows} = camera.screenSize;
        this.drawScene(camera, settings, settings.lodTrianglesPerCell, this._resolveTarget, columns | 0, rows | 0, this.cellHeightPerWidth());
    }

    private cellHeightPerWidth(): number {
        const camera = renderCameraEntity(this.world, this._cameraQuery);
        if (camera === undefined) return DEFAULT_CELL_HEIGHT_PER_WIDTH;
        return cameraComponentsOf(this.world, camera, CELL_RATIO_SPEC)?.cellAspectRatio.value ?? DEFAULT_CELL_HEIGHT_PER_WIDTH;
    }
}

export const CELLS_MESH_PASSES: readonly RenderPassCtor[] = [MeshCellPassSystem];

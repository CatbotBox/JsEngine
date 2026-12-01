import {System} from "../../../engine/core";
import type {RenderPassKind} from "../../../engine/rendering/renderPasses";
import {Camera} from "../../../engine/rendering/camera";
import {CellGrid} from "../cellGrid";
import {LocalToWorld} from "../../../engine/translation";
import {ScreenSize} from "../../../engine/rendering/screenSize";
import {cameraComponentsOf, RenderCameraOverride, renderCameraComponents, renderCameraEntity} from "../../../engine/rendering/renderCameraOverride";
import {CellRenderSystemGroup} from "../cellRenderSystemGroup";
import {RenderMesh} from "../../../engine/rendering/3d/renderMesh";
import {WorldSpaceRenderBounds} from "../../../engine/rendering/worldSpaceRenderBounds";
import {FieldOfView} from "../../../engine/rendering/3d/fieldOfView";
import {MeshRenderSettings} from "../../../engine/rendering/3d/meshRenderSettings";
import {MeshRenderStats} from "../../../engine/rendering/3d/meshRenderStats";
import {CellAspectRatio, DEFAULT_CELL_HEIGHT_PER_WIDTH} from "../cellAspectRatio";
import {MeshSceneDrawer} from "../../../engine/rendering/3d/software/meshSceneDrawer";
import {CellResolveTarget} from "./cellResolveTarget";
import {MeshCellPassSettings} from "./meshCellPassSettings";
import {RenderMeshBoundsSystem} from "../../../engine/rendering/3d/renderMeshBoundsSystem";
import {SceneLights} from "../../../engine/rendering/3d/lighting/sceneLights";
import {SceneLightsGatherSystem} from "../../../engine/rendering/3d/lighting/sceneLightsGatherSystem";
import {UiCellPassSystem} from "../uiCellPassSystem";
import type {SystemCtor} from "../../../engine/core/system";

const CAMERA_SPEC = {
    camera: Camera,
    screenSize: ScreenSize,
    localToWorld: LocalToWorld,
    fov: FieldOfView,
};
const CELL_RATIO_SPEC = {cellAspectRatio: CellAspectRatio};

export class MeshCellPassSystem extends System {
    public static readonly renderPass: RenderPassKind = "meshes";

    private _settingsQuery = this.createEntityQuery([MeshCellPassSettings]);
    private _meshSettingsQuery = this.createEntityQuery([MeshRenderSettings]);
    private _cameraQuery = this.createEntityQuery([Camera, ScreenSize, LocalToWorld, FieldOfView]);
    private _alwaysRenderQuery = this.createEntityQuery([RenderMesh, LocalToWorld], [WorldSpaceRenderBounds]);
    private _selectiveRenderQuery = this.createEntityQuery([RenderMesh, LocalToWorld, WorldSpaceRenderBounds]);

    private readonly _defaultMeshSettings = new MeshRenderSettings();
    private _drawer!: MeshSceneDrawer;
    private _resolveTarget = new CellResolveTarget();

    override systemGroup() {
        return CellRenderSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiCellPassSystem];
    }

    protected onCreate() {
        this._drawer = new MeshSceneDrawer({
            meshesWithoutBounds: this._alwaysRenderQuery,
            meshesWithBounds: this._selectiveRenderQuery,
        }, this.world.platform.workers);
        this.world.resources.getOrCreate(MeshRenderStats);
        this.requireAllForUpdate(this._settingsQuery);
        this.requireQueryOrResourceForUpdate(this._cameraQuery, RenderCameraOverride);
        this.requireAnyForUpdate(this._alwaysRenderQuery);
        this.requireAnyForUpdate(this._selectiveRenderQuery);
        this.world.ensureSystemExists(RenderMeshBoundsSystem);
        this.world.ensureSystemExists(SceneLightsGatherSystem);
    }

    onUpdate() {
        this._drawer.resetStats();
        this.draw();
        this.world.resources.getOrCreate(MeshRenderStats).record(this.world.tryGetSystem(CellRenderSystemGroup), this._drawer);
    }

    private draw(): void {
        const settings = this._settingsQuery.getSingleton({settings: MeshCellPassSettings}).settings;
        const meshSettings = this._meshSettingsQuery.tryGetSingleton({settings: MeshRenderSettings})?.settings ?? this._defaultMeshSettings;
        const cameraEntity = renderCameraComponents(this.world, this._cameraQuery, CAMERA_SPEC);
        if (cameraEntity === undefined) return;

        const dualScreenBuffer = this.world.resources.tryGet(CellGrid);
        if (!dualScreenBuffer) return;

        this._resolveTarget.begin(dualScreenBuffer.screenBuffer, settings);
        this._drawer.draw({
            target: this._resolveTarget,
            width: cameraEntity.screenSize.x | 0,
            height: cameraEntity.screenSize.y | 0,
            rasterPixelHeightPerWidth: this.cellHeightPerWidth(),
            cameraMatrix: cameraEntity.localToWorld.matrix,
            fieldOfViewRadians: cameraEntity.fov.radians,
            rasterizerConfig: settings.toRasterizerConfig(this.world.platform, meshSettings),
            lod: meshSettings.lod,
            lodTrianglesPerRasterPixel: settings.lodTrianglesPerCell,
            lodBias: meshSettings.lodBias,
            sceneLights: this.world.resources.tryGet(SceneLights),
        });
    }

    private cellHeightPerWidth(): number {
        const camera = renderCameraEntity(this.world, this._cameraQuery);
        if (camera === undefined) return DEFAULT_CELL_HEIGHT_PER_WIDTH;
        return cameraComponentsOf(this.world, camera, CELL_RATIO_SPEC)?.cellAspectRatio.value ?? DEFAULT_CELL_HEIGHT_PER_WIDTH;
    }

    override onDestroy(): void {
        this._drawer.dispose();
    }
}

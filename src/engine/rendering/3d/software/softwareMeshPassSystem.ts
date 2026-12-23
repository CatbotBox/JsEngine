import {System} from "../../../core";
import type {SystemGroup} from "../../../core";
import {LocalToWorld} from "../../../translation";
import {renderTargetDrawsWorld} from "../../renderCameraOverride";
import {WorldSpaceRenderBounds} from "../../worldSpaceRenderBounds";
import type {FieldOfView} from "../fieldOfView";
import {SceneLights} from "../lighting/sceneLights";
import {SceneLightsGatherSystem} from "../lighting/sceneLightsGatherSystem";
import {MeshCrowd} from "../meshCrowd";
import {MeshRenderSettings} from "../meshRenderSettings";
import {MeshRenderStats} from "../meshRenderStats";
import type {RenderWalkCounter} from "../meshRenderStats";
import {RenderMesh} from "../renderMesh";
import {RenderMeshBoundsSystem} from "../renderMeshBoundsSystem";
import type {MeshRasterizerConfig} from "./meshRasterizer";
import {MeshSceneDrawer} from "./meshSceneDrawer";
import type {RasterTarget} from "./rasterTarget";
import type {RasterWorkerHost} from "./rasterWorkerCount";

export interface SoftwareMeshCamera {
    readonly localToWorld: LocalToWorld;
    readonly fov: FieldOfView;
}

export interface SoftwareMeshPassSettings {
    toRasterizerConfig(host: RasterWorkerHost, meshes: MeshRenderSettings): MeshRasterizerConfig;
}

export abstract class SoftwareMeshPassSystem extends System {
    private readonly _meshesWithoutBounds = this.createEntityQuery([RenderMesh, LocalToWorld], [WorldSpaceRenderBounds]);
    private readonly _meshesWithBounds = this.createEntityQuery([RenderMesh, LocalToWorld, WorldSpaceRenderBounds]);
    private readonly _defaultMeshSettings = new MeshRenderSettings();
    private _drawer!: MeshSceneDrawer;

    protected abstract override systemGroup(): new () => SystemGroup & RenderWalkCounter;

    protected abstract draw(): void;

    protected override onCreate(): void {
        this._drawer = new MeshSceneDrawer({meshesWithoutBounds: this._meshesWithoutBounds, meshesWithBounds: this._meshesWithBounds}, this.world.platform.workers);
        this.world.resources.getOrCreate(MeshRenderStats);
        this.requireQueryOrResourceForUpdate([RenderMesh, LocalToWorld], MeshCrowd);
        this.world.ensureSystemExists(RenderMeshBoundsSystem);
        this.world.ensureSystemExists(SceneLightsGatherSystem);
    }

    protected override onDestroy(): void {
        this._drawer.dispose();
    }

    onUpdate() {
        this._drawer.resetStats();
        if (renderTargetDrawsWorld(this.world)) this.draw();
        this.world.resources.getOrCreate(MeshRenderStats).record(this.world.tryGetSystem(this.systemGroup()), this._drawer);
    }

    protected drawScene(
        camera: SoftwareMeshCamera, settings: SoftwareMeshPassSettings, lodTrianglesPerRasterPixel: number,
        target: RasterTarget, width: number, height: number, rasterPixelHeightPerWidth: number,
    ): void {
        const meshSettings = this.world.resources.tryGet(MeshRenderSettings) ?? this._defaultMeshSettings;
        this._drawer.draw({
            target,
            width,
            height,
            rasterPixelHeightPerWidth,
            cameraMatrix: camera.localToWorld.matrix,
            fieldOfViewRadians: camera.fov.radians,
            rasterizerConfig: settings.toRasterizerConfig(this.world.platform, meshSettings),
            lod: meshSettings.lod,
            lodTrianglesPerRasterPixel,
            lodBias: meshSettings.lodBias,
            sceneLights: this.world.resources.tryGet(SceneLights),
            crowd: this.world.resources.tryGet(MeshCrowd),
        });
    }
}

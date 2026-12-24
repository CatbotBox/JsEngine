import {System} from "../../../core";
import type {Entity, EntityQuery, SystemGroup} from "../../../core";
import {ComponentLookup} from "../../../core/componentLookup";
import {LocalToWorld} from "../../../translation";
import type {RedrawAwarePass} from "../../frameRedraw";
import {renderCameraEntity, renderTargetDrawsWorld} from "../../renderCameraOverride";
import {WorldSpaceRenderBounds} from "../../worldSpaceRenderBounds";
import {FieldOfView} from "../fieldOfView";
import {SceneLights} from "../lighting/sceneLights";
import {SceneLightsGatherSystem} from "../lighting/sceneLightsGatherSystem";
import {MeshCrowd} from "../meshCrowd";
import {MeshRenderSettings} from "../meshRenderSettings";
import {MeshRenderStats} from "../meshRenderStats";
import type {RenderWalkCounter} from "../meshRenderStats";
import {RenderMesh} from "../renderMesh";
import {RenderMeshBoundsSystem} from "../renderMeshBoundsSystem";
import {DrawnMeshScene} from "./drawnMeshScene";
import type {MeshRasterizerConfig} from "./meshRasterizer";
import {MeshSceneDrawer} from "./meshSceneDrawer";
import type {RasterTarget} from "./rasterTarget";
import type {RasterWorkerHost} from "./rasterWorkerCount";

const READ_ONLY = true;

enum DrawnContent {
    Unknown,
    WorldLeftOut,
    Scene,
}

export interface SoftwareMeshCamera {
    readonly localToWorld: LocalToWorld;
    readonly fov: FieldOfView;
}

export interface SoftwareMeshPassSettings {
    toRasterizerConfig(host: RasterWorkerHost, meshes: MeshRenderSettings): MeshRasterizerConfig;
}

export abstract class SoftwareMeshPassSystem extends System implements RedrawAwarePass {
    protected abstract readonly cameraQuery: Pick<EntityQuery, "enabledEntityCount" | "firstEntity">;
    private readonly _meshesWithoutBounds = this.createEntityQuery([RenderMesh, LocalToWorld], [WorldSpaceRenderBounds]);
    private readonly _meshesWithBounds = this.createEntityQuery([RenderMesh, LocalToWorld, WorldSpaceRenderBounds]);
    private readonly _localToWorlds = new ComponentLookup(this, LocalToWorld);
    private readonly _fieldsOfView = new ComponentLookup(this, FieldOfView);
    private readonly _defaultMeshSettings = new MeshRenderSettings();
    private readonly _drawnScene = new DrawnMeshScene(this._meshesWithoutBounds, this._meshesWithBounds);
    private _drawnContent = DrawnContent.Unknown;
    private _drawer!: MeshSceneDrawer;

    protected abstract override systemGroup(): new () => SystemGroup & RenderWalkCounter;

    protected abstract passSettings(): SoftwareMeshPassSettings | undefined;

    protected abstract rasterPixelHeightPerWidth(camera: Entity): number;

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

    public drawsSameAsLastFrame(): boolean {
        if (!renderTargetDrawsWorld(this.world)) return this._drawnContent === DrawnContent.WorldLeftOut;
        return this._drawnContent === DrawnContent.Scene && !this._drawer.lostWorkerPool && this.sceneDrawsSame();
    }

    onUpdate() {
        const drawsWorld = renderTargetDrawsWorld(this.world);
        this._drawnContent = drawsWorld ? DrawnContent.Unknown : DrawnContent.WorldLeftOut;
        this._drawer.resetStats();
        if (drawsWorld) this.draw();
        this.world.resources.getOrCreate(MeshRenderStats).record(this.world.tryGetSystem(this.systemGroup()), this._drawer);
    }

    protected drawScene(
        camera: SoftwareMeshCamera, settings: SoftwareMeshPassSettings, lodTrianglesPerRasterPixel: number,
        target: RasterTarget, width: number, height: number, rasterPixelHeightPerWidth: number,
    ): void {
        const meshSettings = this.meshSettings(), sceneLights = this.world.resources.tryGet(SceneLights), crowd = this.world.resources.tryGet(MeshCrowd);
        const cameraMatrix = camera.localToWorld.matrix, fieldOfViewRadians = camera.fov.radians;
        this._drawer.draw({
            target,
            width,
            height,
            rasterPixelHeightPerWidth,
            cameraMatrix,
            fieldOfViewRadians,
            rasterizerConfig: settings.toRasterizerConfig(this.world.platform, meshSettings),
            lod: meshSettings.lod,
            lodTrianglesPerRasterPixel,
            lodBias: meshSettings.lodBias,
            sceneLights,
            crowd,
        });
        this._drawnScene.rememberCamera(cameraMatrix, fieldOfViewRadians, rasterPixelHeightPerWidth);
        this._drawnScene.rememberSettings(settings, meshSettings);
        this._drawnScene.rememberLights(sceneLights);
        this._drawnScene.rememberMeshes();
        this._drawnScene.rememberCrowd(crowd);
        this._drawnContent = DrawnContent.Scene;
    }

    private sceneDrawsSame(): boolean {
        const settings = this.passSettings(), camera = renderCameraEntity(this.world, this.cameraQuery);
        if (settings === undefined || camera === undefined) return false;
        const localToWorld = this._localToWorlds.tryGetComponent(camera, READ_ONLY), fieldOfView = this._fieldsOfView.tryGetComponent(camera, READ_ONLY);
        if (localToWorld === undefined || fieldOfView === undefined) return false;
        const drawn = this._drawnScene;
        return drawn.hasSameCamera(localToWorld.matrix, fieldOfView.radians, this.rasterPixelHeightPerWidth(camera))
            && drawn.hasSameSettings(settings, this.meshSettings())
            && drawn.hasSameLights(this.world.resources.tryGet(SceneLights))
            && drawn.hasSameCrowd(this.world.resources.tryGet(MeshCrowd))
            && drawn.hasSameMeshes();
    }

    private meshSettings(): MeshRenderSettings {
        return this.world.resources.tryGet(MeshRenderSettings) ?? this._defaultMeshSettings;
    }
}

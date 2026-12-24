import type {ReadonlyVec16} from "../../../math/types/vec";
import {SceneLights} from "../lighting/sceneLights";
import type {MeshCrowd} from "../meshCrowd";
import {DrawnCamera} from "./drawnCamera";
import {DrawnMaterials} from "./drawnMaterials";
import {DrawnMeshes} from "./drawnMeshes";
import type {DrawnMeshQuery} from "./drawnMeshes";
import {DrawnSettings} from "./drawnSettings";

const NO_CROWD = -1;

export class DrawnMeshScene {
    private readonly _camera = new DrawnCamera();
    private readonly _passSettings = new DrawnSettings();
    private readonly _meshSettings = new DrawnSettings();
    private readonly _lights = new SceneLights();
    private readonly _materials = new DrawnMaterials();
    private readonly _meshesWithoutBounds: DrawnMeshes;
    private readonly _meshesWithBounds: DrawnMeshes;
    private _hadLights = false;
    private _crowdVersion = NO_CROWD;

    public constructor(meshesWithoutBounds: DrawnMeshQuery, meshesWithBounds: DrawnMeshQuery) {
        this._meshesWithoutBounds = new DrawnMeshes(meshesWithoutBounds);
        this._meshesWithBounds = new DrawnMeshes(meshesWithBounds);
    }

    public rememberCamera(matrix: ReadonlyVec16, fieldOfViewRadians: number, rasterPixelHeightPerWidth: number): void {
        this._camera.remember(matrix, fieldOfViewRadians, rasterPixelHeightPerWidth);
    }

    public hasSameCamera(matrix: ReadonlyVec16, fieldOfViewRadians: number, rasterPixelHeightPerWidth: number): boolean {
        return this._camera.drawsSame(matrix, fieldOfViewRadians, rasterPixelHeightPerWidth);
    }

    public rememberSettings(passSettings: object, meshSettings: object): void {
        this._passSettings.remember(passSettings);
        this._meshSettings.remember(meshSettings);
    }

    public hasSameSettings(passSettings: object, meshSettings: object): boolean {
        return this._passSettings.drawsSame(passSettings) && this._meshSettings.drawsSame(meshSettings);
    }

    public rememberLights(lightsOrNone: SceneLights | undefined): void {
        this._hadLights = lightsOrNone !== undefined;
        if (lightsOrNone !== undefined) this._lights.copyFrom(lightsOrNone);
    }

    public hasSameLights(lightsOrNone: SceneLights | undefined): boolean {
        return lightsOrNone === undefined ? !this._hadLights : this._hadLights && lightsOrNone.sameLightsAs(this._lights);
    }

    public rememberCrowd(crowdOrNone: MeshCrowd | undefined): void {
        this._crowdVersion = crowdOrNone?.version ?? NO_CROWD;
    }

    public hasSameCrowd(crowdOrNone: MeshCrowd | undefined): boolean {
        return (crowdOrNone?.version ?? NO_CROWD) === this._crowdVersion;
    }

    public rememberMeshes(): void {
        this._meshesWithoutBounds.remember();
        this._meshesWithBounds.remember();
        this._materials.forget();
        this._materials.rememberThoseOf(this._meshesWithoutBounds.meshes);
        this._materials.rememberThoseOf(this._meshesWithBounds.meshes);
    }

    public hasSameMeshes(): boolean {
        return this._meshesWithoutBounds.drawSame() && this._meshesWithBounds.drawSame() && this._materials.drawSame();
    }
}

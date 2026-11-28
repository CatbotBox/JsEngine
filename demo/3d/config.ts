import {Resource} from "@jsengine/engine/core";
import {Vec3} from "@jsengine/engine/math";
import type {ShaderSource} from "@jsengine/engine/rendering";
import {WHITE_RGB} from "@jsengine/engine/rendering";
import type {Int, PrefabAsset, Rgb, TextLines} from "@jsengine/engine/scene";

const UNSCALED = 1;

export class ModelEntry {
    public prefab: PrefabAsset | undefined = undefined;
    public loadOnDemand = false;
}

export class ModelControlConfig {
    public rotateStepRad = 0;
    public scaleStep = UNSCALED;
}

export class RenderPacingPreset {
    public label = "";
    public renderRate = 0;
    public matchDisplay = false;
}

export class SupersamplePreset {
    public action = "";
    public x: Int = UNSCALED;
    public y: Int = UNSCALED;
}

export class SurfaceShaderChoice {
    public name = "";
    public shader: ShaderSource | undefined = undefined;
    public params: number[] = [];
    public instancePhaseParam: Int | undefined = undefined;
    public instancePhaseStepSeconds = 0;
}

export class GroundPlaneConfig {
    public halfSizeUnits = 0;
    public heightUnits = 0;
    public color: Rgb = WHITE_RGB;
}

export class DroppedBoxConfig {
    public prefab: PrefabAsset | undefined = undefined;
    public spawnPositionUnits: Vec3 = Vec3.alloc();
    public spawnJitterUnits = 0;
    public despawnBelowUnits = 0;
}

export class Demo3dHudConfig {
    public rateWindowMs = 0;
    public rateDecimals: Int = 0;
    public fpsLines: TextLines = [];
    public pacingWithCpuLimitFormat = "";
    public statsLines: TextLines = [];
    public rasterWorkersLine = "";
    public presentationLine = "";
    public lodLevelsFormat = "";
    public lodLevelsShown: Int = 0;
    public lodLevelSeparator = "";
    public singleThreadedRasterText = "";
    public nextModelFormat = "";
    public noModelsFormat = "";
    public downloadFormat = "";
    public queuedSpawnsFormat = "";
    public downloadFailedFormat = "";
    public megabyteDecimals: Int = 0;
}

export class Demo3dConfig extends Resource {
    public models: ModelEntry[] = [];
    public modelControls = new ModelControlConfig();
    public sunRotateStepRad = 0;
    public lodBiasStepLevels: Int = 0;
    public renderPacing: RenderPacingPreset[] = [];
    public supersample: SupersamplePreset[] = [];
    public surfaceShaders: SurfaceShaderChoice[] = [];
    public groundPlane = new GroundPlaneConfig();
    public showcaseLights: PrefabAsset[] = [];
    public randomSeed: Int | undefined = undefined;
    public droppedBoxes = new DroppedBoxConfig();
    public hud = new Demo3dHudConfig();
}

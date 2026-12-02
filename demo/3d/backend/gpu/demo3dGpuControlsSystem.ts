import {System} from "@jsengine/engine/core";
import type {Resource} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {GpuRenderBackend} from "@jsengine/engine/rendering";
import {
    GpuMeshPassSettings,
    GpuPostProcessSettings,
    GpuShadowSettings,
    LINEAR_TEXTURE_FILTERING,
    MULTISAMPLE_COUNT,
    NEAREST_TEXTURE_FILTERING,
    SINGLE_SAMPLE_COUNT,
} from "@jsengine/backends/gpu";
import type {GpuSampleCount, GpuTextureFiltering} from "@jsengine/backends/gpu";
import {Demo3dConfig} from "../../generated/config";
import type {SupersamplePreset} from "../../generated/config";
import {SupersamplePresetKeys} from "../../scripts/supersamplePresetKeys";
import {DemoSurfaceShaderSystem} from "./gpuSurfaceShaders";
import {projectInputActionsOf} from "../../generated/inputActions";
import type {ProjectInputActions} from "../../generated/inputActions";

const GPU_CONTROLS_PRIORITY = -20;
const SINGLE_SAMPLE_PER_PIXEL = 1;

function otherTextureFiltering(filtering: GpuTextureFiltering): GpuTextureFiltering {
    return filtering === LINEAR_TEXTURE_FILTERING ? NEAREST_TEXTURE_FILTERING : LINEAR_TEXTURE_FILTERING;
}

function sampleCountOf(preset: SupersamplePreset): GpuSampleCount {
    return preset.x * preset.y > SINGLE_SAMPLE_PER_PIXEL ? MULTISAMPLE_COUNT : SINGLE_SAMPLE_COUNT;
}

export class Demo3dGpuControlsSystem extends System {
    private _actions!: ProjectInputActions;
    private _supersamplePresets!: SupersamplePresetKeys;
    private _parkedShadowSettings: GpuShadowSettings | undefined;
    private _parkedPostProcessSettings: GpuPostProcessSettings | undefined;

    override priority(): number {
        return GPU_CONTROLS_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(GpuRenderBackend);
        this.requireResourceForUpdate(Demo3dConfig);
        this._actions = projectInputActionsOf(this.world);
        this._supersamplePresets = new SupersamplePresetKeys(this.world);
    }

    onUpdate(): void {
        const input = this.world.resources.get(Input);
        if (input.actionPressed(this._actions.toggleTextureFiltering)) {
            this.changeSettings(settings => settings.textureFiltering = otherTextureFiltering(settings.textureFiltering));
        }
        if (input.actionPressed(this._actions.cycleSurfaceShader)) this.world.tryGetSystem(DemoSurfaceShaderSystem)?.cycle();
        if (input.actionPressed(this._actions.toggleShadows)) this.toggleShadows();
        if (input.actionPressed(this._actions.togglePostProcessing)) this.togglePostProcessing();
        const preset = this._supersamplePresets.pressedPreset();
        if (preset === undefined) return;
        this.changeSettings(settings => settings.sampleCount = sampleCountOf(preset));
    }

    private changeSettings(change: (settings: GpuMeshPassSettings) => void): void {
        const settings = this.world.resources.tryGet(GpuMeshPassSettings);
        if (settings !== undefined) change(settings);
    }

    private toggleShadows(): void {
        this._parkedShadowSettings = this.toggle(GpuShadowSettings, this._parkedShadowSettings);
    }

    private togglePostProcessing(): void {
        this._parkedPostProcessSettings = this.toggle(GpuPostProcessSettings, this._parkedPostProcessSettings);
    }

    private toggle<T extends Resource>(type: new () => T, parkedOrNone: T | undefined): T | undefined {
        const resources = this.world.resources;
        const current = resources.tryGet(type);
        if (current !== undefined) {
            resources.remove(type);
            return current;
        }
        resources.insert(parkedOrNone ?? new type());
        return undefined;
    }
}

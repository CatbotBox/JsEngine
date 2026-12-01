import {BeforeTranslationSystemGroup, FrameLoopSettings, System} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {RenderPasses} from "@jsengine/engine/rendering";
import {MeshRenderSettings} from "@jsengine/engine/rendering/3d";
import {Demo3dSession, sessionOf} from "./session";
import {Demo3dConfig} from "./config";
import {INCLUDING_DISABLED} from "./worldAccess";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const RENDER_CONTROLS_PRIORITY = -10;
const LESS_DETAIL_SIGN = 1;
const MORE_DETAIL_SIGN = -1;
const NEXT_INDEX_STEP = 1;

export class Demo3dRenderControlsSystem extends System {
    private _frameLoops = this.createEntityQuery([FrameLoopSettings]);
    private _meshSettings = this.createEntityQuery([MeshRenderSettings]);
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override priority(): number {
        return RENDER_CONTROLS_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(Demo3dConfig);
        this.requireResourceForUpdate(Demo3dSession);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const input = this.world.resources.get(Input);
        const actions = this._actions;
        if (input.actionPressed(actions.toggleMeshPass)) this.world.resources.tryGet(RenderPasses)?.toggle("meshes");
        if (input.actionPressed(actions.toggleTextures)) this.changeMeshSettings(settings => settings.textures = !settings.textures);
        if (input.actionPressed(actions.toggleLod)) this.changeMeshSettings(settings => settings.lod = !settings.lod);
        if (input.actionPressed(actions.lessDetail)) this.changeLodBias(LESS_DETAIL_SIGN * this.config().lodBiasStepLevels);
        if (input.actionPressed(actions.moreDetail)) this.changeLodBias(MORE_DETAIL_SIGN * this.config().lodBiasStepLevels);
        if (input.actionPressed(actions.cycleRenderPacing)) this.cycleRenderPacing();
    }

    private config(): Demo3dConfig {
        return this.world.resources.get(Demo3dConfig);
    }

    private changeMeshSettings(change: (settings: MeshRenderSettings) => void): void {
        this._meshSettings.stream({write: {settings: MeshRenderSettings}}, INCLUDING_DISABLED).consume(({settings}) => change(settings));
    }

    private changeLodBias(levels: number): void {
        this.changeMeshSettings(settings => settings.lodBias += levels);
    }

    private cycleRenderPacing(): void {
        const session = sessionOf(this.world);
        const presets = this.config().renderPacing;
        if (presets.length === 0) return;
        session.renderPacingIndex = (session.renderPacingIndex + NEXT_INDEX_STEP) % presets.length;
        const preset = presets[session.renderPacingIndex];
        this._frameLoops.stream({write: {settings: FrameLoopSettings}}, INCLUDING_DISABLED).consume(({settings}) => {
            settings.renderRate = preset.renderRate;
            settings.matchDisplay = preset.matchDisplay;
        });
    }
}

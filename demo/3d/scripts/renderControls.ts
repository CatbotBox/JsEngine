import {FrameLoopSettings, System} from "@jsengine/engine/core";
import {Input, resolveInputActions} from "@jsengine/engine/input";
import type {ResolvedInputActions} from "@jsengine/engine/input";
import {RenderPasses} from "@jsengine/engine/rendering";
import {MeshRenderSettings} from "@jsengine/engine/rendering/3d";
import {Demo3dSession, sessionOf} from "./session";
import {Demo3dConfig} from "./config";
import {INCLUDING_DISABLED} from "./worldAccess";

const RENDER_CONTROLS_PRIORITY = -10;
const LESS_DETAIL_SIGN = 1;
const MORE_DETAIL_SIGN = -1;
const NEXT_INDEX_STEP = 1;

const RenderControlsAction = {
    ToggleMeshPass: "toggleMeshPass",
    ToggleTextures: "toggleTextures",
    ToggleLod: "toggleLod",
    LessDetail: "lessDetail",
    MoreDetail: "moreDetail",
    CycleRenderPacing: "cycleRenderPacing",
} as const;

export class Demo3dRenderControlsSystem extends System {
    private _frameLoops = this.createEntityQuery([FrameLoopSettings]);
    private _meshSettings = this.createEntityQuery([MeshRenderSettings]);
    private _actions!: ResolvedInputActions<typeof RenderControlsAction>;

    override priority(): number {
        return RENDER_CONTROLS_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(Demo3dConfig);
        this.requireResourceForUpdate(Demo3dSession);
        this._actions = resolveInputActions(this.world, RenderControlsAction);
    }

    onUpdate(): void {
        const input = this.world.resources.get(Input);
        const actions = this._actions;
        if (input.actionPressed(actions.ToggleMeshPass)) this.world.resources.tryGet(RenderPasses)?.toggle("meshes");
        if (input.actionPressed(actions.ToggleTextures)) this.changeMeshSettings(settings => settings.textures = !settings.textures);
        if (input.actionPressed(actions.ToggleLod)) this.changeMeshSettings(settings => settings.lod = !settings.lod);
        if (input.actionPressed(actions.LessDetail)) this.changeLodBias(LESS_DETAIL_SIGN * this.config().lodBiasStepLevels);
        if (input.actionPressed(actions.MoreDetail)) this.changeLodBias(MORE_DETAIL_SIGN * this.config().lodBiasStepLevels);
        if (input.actionPressed(actions.CycleRenderPacing)) this.cycleRenderPacing();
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

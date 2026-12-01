import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {CellsRenderBackend} from "@jsengine/engine/rendering";
import {MeshCellPassSettings} from "@jsengine/backends/cells/3d";
import {SupersamplePresetKeys} from "../../scripts/supersamplePresetKeys";
import {Demo3dConfig} from "../../scripts/config";
import {INCLUDING_DISABLED} from "../../scripts/worldAccess";
import {projectInputActionsOf} from "../../generated/inputActions";
import type {ProjectInputActions} from "../../generated/inputActions";

const CELLS_CONTROLS_PRIORITY = -20;

export class Demo3dCellsControlsSystem extends System {
    private _settings = this.createEntityQuery([MeshCellPassSettings]);
    private _actions!: ProjectInputActions;
    private _supersamplePresets!: SupersamplePresetKeys;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override priority(): number {
        return CELLS_CONTROLS_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(CellsRenderBackend);
        this.requireResourceForUpdate(Demo3dConfig);
        this._actions = projectInputActionsOf(this.world);
        this._supersamplePresets = new SupersamplePresetKeys(this.world);
    }

    onUpdate(): void {
        if (this.world.resources.get(Input).actionPressed(this._actions.toggleHalfBlock)) {
            this.changeSettings(settings => settings.halfBlockCells = !settings.halfBlockCells);
        }
        const preset = this._supersamplePresets.pressedPreset();
        if (preset === undefined) return;
        this.changeSettings(settings => {
            settings.supersampleX = preset.x;
            settings.supersampleY = preset.y;
        });
    }

    private changeSettings(change: (settings: MeshCellPassSettings) => void): void {
        this._settings.stream({write: {settings: MeshCellPassSettings}}, INCLUDING_DISABLED).consume(({settings}) => change(settings));
    }
}

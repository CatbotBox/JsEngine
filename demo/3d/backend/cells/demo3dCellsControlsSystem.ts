import {System} from "@jsengine/engine/core";
import {Input, resolveInputActions} from "@jsengine/engine/input";
import type {ResolvedInputActions} from "@jsengine/engine/input";
import {CellsRenderBackend} from "@jsengine/engine/rendering";
import {MeshCellPassSettings} from "@jsengine/backends/cells/3d";
import {SupersamplePresetKeys} from "../../scripts/supersamplePresetKeys";
import {Demo3dConfig} from "../../scripts/config";
import {INCLUDING_DISABLED} from "../../scripts/worldAccess";

const CELLS_CONTROLS_PRIORITY = -20;

const Demo3dCellsAction = {
    ToggleHalfBlock: "toggleHalfBlock",
} as const;

export class Demo3dCellsControlsSystem extends System {
    private _settings = this.createEntityQuery([MeshCellPassSettings]);
    private _actions!: ResolvedInputActions<typeof Demo3dCellsAction>;
    private _supersamplePresets!: SupersamplePresetKeys;

    override priority(): number {
        return CELLS_CONTROLS_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(CellsRenderBackend);
        this.requireResourceForUpdate(Demo3dConfig);
        this._actions = resolveInputActions(this.world, Demo3dCellsAction);
        this._supersamplePresets = new SupersamplePresetKeys(this.world);
    }

    onUpdate(): void {
        if (this.world.resources.get(Input).actionPressed(this._actions.ToggleHalfBlock)) {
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

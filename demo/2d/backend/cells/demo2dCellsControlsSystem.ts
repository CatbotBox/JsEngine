import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {CellsRenderBackend} from "@jsengine/engine/rendering";
import {SpriteCellPassSettings} from "@jsengine/backends/cells/2d";
import {INCLUDING_DISABLED} from "../../scripts/worldAccess";
import {projectInputActionsOf} from "../../generated/inputActions";
import type {ProjectInputActions} from "../../generated/inputActions";

const CELLS_CONTROLS_PRIORITY = -20;

export class Demo2dCellsControlsSystem extends System {
    private _settings = this.createEntityQuery([SpriteCellPassSettings]);
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override priority(): number {
        return CELLS_CONTROLS_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(CellsRenderBackend);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        if (this.world.resources.get(Input).actionPressed(this._actions.toggleHalfBlockCells)) this.toggleHalfBlockCells();
    }

    private toggleHalfBlockCells(): void {
        this._settings.stream({write: {settings: SpriteCellPassSettings}}, INCLUDING_DISABLED).consume(({settings}) => {
            settings.halfBlockCells = !settings.halfBlockCells;
        });
    }
}

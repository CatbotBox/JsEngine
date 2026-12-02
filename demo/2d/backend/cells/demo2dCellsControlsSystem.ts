import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {CellsRenderBackend} from "@jsengine/engine/rendering";
import {SpriteCellPassSettings} from "@jsengine/backends/cells/2d";
import {projectInputActionsOf} from "../../generated/inputActions";
import type {ProjectInputActions} from "../../generated/inputActions";


export class Demo2dCellsControlsSystem extends System {
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(CellsRenderBackend);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        if (this.world.resources.get(Input).actionPressed(this._actions.toggleHalfBlockCells)) this.toggleHalfBlockCells();
    }

    private toggleHalfBlockCells(): void {
        const settings = this.world.resources.tryGet(SpriteCellPassSettings);
        if (settings !== undefined) settings.halfBlockCells = !settings.halfBlockCells;
    }
}

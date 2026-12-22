import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {quitUnlessInBrowser} from "./quitting";

export class MarbleQuitSystem extends System {
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        if (this.world.resources.get(Input).actionPressed(this._actions.quit)) quitUnlessInBrowser(this.world);
    }
}

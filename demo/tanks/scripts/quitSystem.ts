import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {quitGameIfPossible} from "./quitting";

export class QuitSystem extends System {
    private _actions!: ProjectInputActions;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        if (this.world.resources.get(Input).actionPressed(this._actions.quit)) quitGameIfPossible(this.world);
    }
}

import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {requireDebugWorld} from "@jsengine/engine/debugging";
import {DEMO_NAME} from "./worldAccess";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const SHORTCUTS_PRIORITY = -10;

export class Demo3dShortcutsSystem extends System {
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override priority(): number {
        return SHORTCUTS_PRIORITY;
    }

    protected onCreate(): void {
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const input = this.world.resources.get(Input);
        if (input.actionPressed(this._actions.quit)) {
            this.world.requestQuit();
            return;
        }
        if (input.actionPressed(this._actions.logSystemOrder)) requireDebugWorld(this.world, DEMO_NAME).logSystemUpdateOrder();
    }
}

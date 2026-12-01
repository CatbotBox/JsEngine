import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {RenderingSystemGroup, RenderPasses} from "@jsengine/engine/rendering";
import {requireDebugWorld} from "@jsengine/engine/debugging";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const DEMO_NAME = "The 2D demo";
const SHORTCUTS_PRIORITY = -10;

function toggle(system: System | undefined): void {
    if (system) system.enabled = !system.enabled;
}

export class Demo2dShortcutsSystem extends System {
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
        const actions = this._actions;
        if (input.actionPressed(actions.quit)) {
            this.world.requestQuit();
            return;
        }
        if (input.actionPressed(actions.toggleRendering)) toggle(this.world.tryGetSystem(RenderingSystemGroup));
        if (input.actionPressed(actions.toggleSpritePass)) this.world.resources.tryGet(RenderPasses)?.toggle("sprites");
        if (input.actionPressed(actions.logSystemOrder)) requireDebugWorld(this.world, DEMO_NAME).logSystemUpdateOrder();
    }
}

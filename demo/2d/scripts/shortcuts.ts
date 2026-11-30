import {System} from "@jsengine/engine/core";
import {Input, resolveInputActions} from "@jsengine/engine/input";
import type {ResolvedInputActions} from "@jsengine/engine/input";
import {RenderingSystemGroup, RenderPasses} from "@jsengine/engine/rendering";
import {requireDebugWorld} from "@jsengine/engine/debugging";

const DEMO_NAME = "The 2D demo";
const SHORTCUTS_PRIORITY = -10;

const ShortcutAction = {
    ToggleRendering: "toggleRendering",
    ToggleSpritePass: "toggleSpritePass",
    LogSystemOrder: "logSystemOrder",
    Quit: "quit",
} as const;

function toggle(system: System | undefined): void {
    if (system) system.enabled = !system.enabled;
}

export class Demo2dShortcutsSystem extends System {
    private _actions!: ResolvedInputActions<typeof ShortcutAction>;

    override priority(): number {
        return SHORTCUTS_PRIORITY;
    }

    protected onCreate(): void {
        this._actions = resolveInputActions(this.world, ShortcutAction);
    }

    onUpdate(): void {
        const input = this.world.resources.get(Input);
        const actions = this._actions;
        if (input.actionPressed(actions.Quit)) {
            this.world.requestQuit();
            return;
        }
        if (input.actionPressed(actions.ToggleRendering)) toggle(this.world.tryGetSystem(RenderingSystemGroup));
        if (input.actionPressed(actions.ToggleSpritePass)) this.world.resources.tryGet(RenderPasses)?.toggle("sprites");
        if (input.actionPressed(actions.LogSystemOrder)) requireDebugWorld(this.world, DEMO_NAME).logSystemUpdateOrder();
    }
}

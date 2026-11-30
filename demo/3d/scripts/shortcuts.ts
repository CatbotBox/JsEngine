import {System} from "@jsengine/engine/core";
import {Input, resolveInputActions} from "@jsengine/engine/input";
import type {ResolvedInputActions} from "@jsengine/engine/input";
import {requireDebugWorld} from "@jsengine/engine/debugging";
import {DEMO_NAME} from "./worldAccess";

const SHORTCUTS_PRIORITY = -10;

const ShortcutAction = {
    LogSystemOrder: "logSystemOrder",
    Quit: "quit",
} as const;

export class Demo3dShortcutsSystem extends System {
    private _actions!: ResolvedInputActions<typeof ShortcutAction>;

    override priority(): number {
        return SHORTCUTS_PRIORITY;
    }

    protected onCreate(): void {
        this._actions = resolveInputActions(this.world, ShortcutAction);
    }

    onUpdate(): void {
        const input = this.world.resources.get(Input);
        if (input.actionPressed(this._actions.Quit)) {
            this.world.requestQuit();
            return;
        }
        if (input.actionPressed(this._actions.LogSystemOrder)) requireDebugWorld(this.world, DEMO_NAME).logSystemUpdateOrder();
    }
}

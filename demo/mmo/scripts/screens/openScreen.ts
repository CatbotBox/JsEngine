import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import type {Input, InputAction} from "@jsengine/engine/input";

export const NO_SCREEN = "";

export class OpenScreen extends Resource {
    private _name = NO_SCREEN;

    public is(name: string): boolean {
        return this._name === name;
    }

    public toggle(name: string): void {
        this._name = this._name === name ? NO_SCREEN : name;
    }

    public close(): void {
        this._name = NO_SCREEN;
    }
}

export function openScreenOf(world: World): OpenScreen {
    return world.resources.getOrCreate(OpenScreen);
}

export function pressedInScreen(input: Input, action: InputAction): boolean {
    return input.actionPressed(action) || input.events.some(event => event.type === "keyDown" && !event.repeat && input.isActionEvent(event, action));
}

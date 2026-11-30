import type {World} from "../core/world";
import {GamepadStickRepeats} from "./gamepadStickRepeats";
import {Input} from "./input";
import type {InputAction} from "./input";

function pressedWithoutKeyDown(input: Input, action: InputAction): boolean {
    if (!input.actionPressed(action)) return false;
    for (const event of input.events) if (event.type === "keyDown" && input.isActionEvent(event, action)) return false;
    return true;
}

export function actionStepWithoutKeyDown(world: World, action: InputAction): boolean {
    const resources = world.resources;
    if (resources.tryGet(GamepadStickRepeats)?.repeated(action) === true) return true;
    return pressedWithoutKeyDown(resources.get(Input), action);
}

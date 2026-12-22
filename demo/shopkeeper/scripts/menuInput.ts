import type {World} from "@jsengine/engine/core";
import {actionStepWithoutKeyDown, Input} from "@jsengine/engine/input";
import type {InputAction} from "@jsengine/engine/input";

const ONE_STEP = 1;
const NO_STEPS = 0;

export const NO_MENU_STEP = 0;

function stepsOf(world: World, input: Input, action: InputAction): number {
    let steps = actionStepWithoutKeyDown(world, action) ? ONE_STEP : NO_STEPS;
    const events = input.events;
    for (let i = 0; i < events.length; i++) {
        if (events[i].type === "keyDown" && input.isActionEvent(events[i], action)) steps++;
    }
    return steps;
}

export function pressedOverPanel(world: World, action: InputAction): boolean {
    const input = world.resources.get(Input);
    return input.actionPressed(action) || input.events.some(event => event.type === "keyDown" && !event.repeat && input.isActionEvent(event, action));
}

export function menuStepOf(world: World, previous: InputAction, next: InputAction): number {
    const input = world.resources.get(Input);
    return stepsOf(world, input, next) - stepsOf(world, input, previous);
}

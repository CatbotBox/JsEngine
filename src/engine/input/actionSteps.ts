import type {World} from "../core/world";
import {actionStepWithoutKeyDown} from "./actionStepWithoutKeyDown";
import {Input} from "./input";
import type {InputAction} from "./input";

const ONE_STEP = 1;
const NO_STEPS = 0;

export function actionSteps(world: World, action: InputAction): number {
    const input = world.resources.get(Input);
    const padSteps = actionStepWithoutKeyDown(world, action) ? ONE_STEP : NO_STEPS;
    return input.keyboardClaimed ? padSteps : padSteps + input.events.filter(event => event.type === "keyDown" && input.isActionEvent(event, action)).length;
}

import {Component} from "../core/component";
import type {InputAction} from "../input/input";
import type {DeepReadonly} from "../util/tokenUtils";

export const ACTION_VALUE_STEPS = 255;
export const ACTION_HELD = 1;
export const ACTION_NOT_HELD = 0;

const NO_ACTIONS = 0;
const NO_VALUE = 0;
const FULL_VALUE = 1;

export class ActionInput extends Component {
    public held = new Uint8Array(NO_ACTIONS);
    public values = new Uint8Array(NO_ACTIONS);
}

export type ReadonlyActionInput = DeepReadonly<ActionInput>;

export function actionInputHeld(input: ReadonlyActionInput, action: InputAction): boolean {
    return input.held[action] === ACTION_HELD;
}

export function actionInputValue(input: ReadonlyActionInput, action: InputAction): number {
    return action < input.values.length ? input.values[action] / ACTION_VALUE_STEPS : NO_VALUE;
}

export function actionInputAxis(input: ReadonlyActionInput, positive: InputAction, negative: InputAction): number {
    return actionInputValue(input, positive) - actionInputValue(input, negative);
}

export function quantizedActionValue(value: number): number {
    if (!(value > NO_VALUE)) return NO_VALUE;
    return Math.round(Math.min(value, FULL_VALUE) * ACTION_VALUE_STEPS);
}

export function sizeActionInput(input: ActionInput, actionCount: number): void {
    if (input.held.length === actionCount) return;
    input.held = new Uint8Array(actionCount);
    input.values = new Uint8Array(actionCount);
}

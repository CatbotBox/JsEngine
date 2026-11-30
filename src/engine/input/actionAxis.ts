import type {Input, InputAction} from "./input";

export function actionAxis(input: Input, positive: InputAction, negative: InputAction): number {
    return input.actionValue(positive) - input.actionValue(negative);
}

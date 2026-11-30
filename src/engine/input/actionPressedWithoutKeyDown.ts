import type {Input, InputAction} from "./input";

export function actionPressedWithoutKeyDown(input: Input, action: InputAction): boolean {
    if (!input.actionPressed(action)) return false;
    for (const event of input.events) if (event.type === "keyDown" && input.isActionEvent(event, action)) return false;
    return true;
}

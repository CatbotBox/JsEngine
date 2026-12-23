import {bindingOfCapturedKey, bindingOfPadAxis, bindingOfPadButton, bindingText, INPUT_BUTTON_NAMES, INPUT_KEY_NAMES, INPUT_PAD_BUTTON_NAMES, INPUT_PAD_STICK_CHOICES, padStickBinding, padStickText} from "./inputMapDraft";
import type {InputBinding} from "./inputMapDraft";
import type {UiCapturedInput} from "../../engine/ui";

export interface InputBindingChoice {
    readonly label: string;
    readonly group: string;
    readonly binding: InputBinding;
}

export const KEY_GROUP = "Key";
export const MOUSE_BUTTON_GROUP = "Mouse button";
export const PAD_BUTTON_GROUP = "Pad button";
export const PAD_STICK_GROUP = "Pad stick";

export function inputBindingLabel(binding: InputBinding): string {
    return binding.kind === "gamepadAxis" ? padStickText(binding) : bindingText(binding);
}

export function inputBindingOf(captured: UiCapturedInput): InputBinding | undefined {
    switch (captured.kind) {
        case "key":
            return bindingOfCapturedKey(captured);
        case "gamepadButton":
            return bindingOfPadButton(captured.button);
        case "gamepadAxis":
            return bindingOfPadAxis(captured.axis, captured.direction);
    }
}

export function inputBindingChoices(): InputBindingChoice[] {
    return [
        ...INPUT_KEY_NAMES.map((key): InputBindingChoice => ({label: key, group: KEY_GROUP, binding: {kind: "key", key}})),
        ...INPUT_BUTTON_NAMES.map((button): InputBindingChoice => ({label: button, group: MOUSE_BUTTON_GROUP, binding: {kind: "button", button}})),
        ...INPUT_PAD_BUTTON_NAMES.map((button): InputBindingChoice => ({label: button, group: PAD_BUTTON_GROUP, binding: {kind: "gamepadButton", button}})),
        ...INPUT_PAD_STICK_CHOICES.map((stick): InputBindingChoice => ({label: padStickText(stick), group: PAD_STICK_GROUP, binding: padStickBinding(stick)})),
    ];
}

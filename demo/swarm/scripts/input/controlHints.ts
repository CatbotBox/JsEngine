import {InputDevice} from "@jsengine/engine/input";
import type {HudValues} from "@jsengine/engine/ui";
import type {ControlHints, HintText} from "../../generated/config";

const FIRST_CHOICE_NUMBER = 1;

export function hintTextFor(hint: HintText, device: InputDevice): string {
    return device === InputDevice.Keyboard ? hint.keys : hint.pad;
}

export function hintValuesFor(hints: ControlHints, device: InputDevice): HudValues {
    const values: Record<string, string> = {};
    for (const [action, hint] of Object.entries(hints) as [string, HintText][]) values[action] = hintTextFor(hint, device);
    return values;
}

export function augmentChoiceKeyFor(hints: ControlHints, device: InputDevice, choice: number): string {
    const hint = [hints.firstAugment, hints.secondAugment, hints.thirdAugment][choice];
    return hint === undefined ? String(choice + FIRST_CHOICE_NUMBER) : hintTextFor(hint, device);
}

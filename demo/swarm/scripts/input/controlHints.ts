import type {HudValues} from "@jsengine/engine/ui";
import type {ControlHints, HintText} from "../../generated/config";
import {SwarmInputDevice} from "./inputDevice";

const FIRST_CHOICE_NUMBER = 1;

export function hintTextFor(hint: HintText, device: SwarmInputDevice): string {
    return device === SwarmInputDevice.Pad ? hint.pad : hint.keys;
}

export function hintValuesFor(hints: ControlHints, device: SwarmInputDevice): HudValues {
    const values: Record<string, string> = {};
    for (const [action, hint] of Object.entries(hints) as [string, HintText][]) values[action] = hintTextFor(hint, device);
    return values;
}

export function augmentChoiceKeyFor(hints: ControlHints, device: SwarmInputDevice, choice: number): string {
    const hint = [hints.firstAugment, hints.secondAugment, hints.thirdAugment][choice];
    return hint === undefined ? String(choice + FIRST_CHOICE_NUMBER) : hintTextFor(hint, device);
}

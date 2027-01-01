import {hintTextFor, InputDevice} from "@jsengine/engine/input";
import type {ControlHints} from "../../generated/resources";

const FIRST_CHOICE_NUMBER = 1;

export function augmentChoiceKeyFor(hints: ControlHints, device: InputDevice, choice: number): string {
    const hint = [hints.firstAugment, hints.secondAugment, hints.thirdAugment][choice];
    return hint === undefined ? String(choice + FIRST_CHOICE_NUMBER) : hintTextFor(hint, device);
}

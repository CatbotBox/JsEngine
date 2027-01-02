import type {DeviceHint} from "@jsengine/engine/input";
import {hintTextFor, InputDevice} from "@jsengine/engine/input";
import type {InteractionSpot} from "@jsengine/engine/interaction";

export const NO_WORDS = "";

const TOOL_PLACE = "{tool}";
const KEY_GAP = "  ";

export interface UseOffer {
    readonly spotOrNone: Readonly<InteractionSpot> | undefined;
    readonly missingToolOrNone: string | undefined;
    readonly hasJob: boolean;
}

export interface UseTexts {
    readonly key: DeviceHint;
    readonly needsTool: string;
    readonly noJob: string;
}

export interface UseWords {
    readonly button: string;
    readonly prompt: string;
}

export function useWordsFor({spotOrNone, missingToolOrNone, hasJob}: UseOffer, texts: UseTexts, device: InputDevice): UseWords {
    if (spotOrNone !== undefined) return {button: spotOrNone.action, prompt: device === InputDevice.Touch ? NO_WORDS : hintTextFor(texts.key, device) + KEY_GAP + spotOrNone.action};
    if (missingToolOrNone !== undefined) return {button: NO_WORDS, prompt: texts.needsTool.replace(TOOL_PLACE, missingToolOrNone)};
    return {button: NO_WORDS, prompt: hasJob ? NO_WORDS : texts.noJob};
}

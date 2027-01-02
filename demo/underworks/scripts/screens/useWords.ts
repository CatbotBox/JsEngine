import type {DeviceHint} from "@jsengine/engine/input";
import {hintTextFor, InputDevice} from "@jsengine/engine/input";

export const NO_WORDS = "";

const TOOL_PLACE = "{tool}";
const KEY_GAP = "  ";
const WORDS_GAP = "    ";

export interface UseOffer {
    readonly actionOrNone: string | undefined;
    readonly missingToolOrNone: string | undefined;
    readonly hasJob: boolean;
    readonly shapeOrNone: string | undefined;
    readonly lacksPieces: boolean;
}

export interface UseTexts {
    readonly key: DeviceHint;
    readonly needsTool: string;
    readonly noJob: string;
    readonly noPipes: string;
    readonly shapeKey: DeviceHint;
}

export interface UseWords {
    readonly button: string;
    readonly prompt: string;
}

export function useWordsFor({actionOrNone, missingToolOrNone, hasJob, shapeOrNone, lacksPieces}: UseOffer, texts: UseTexts, device: InputDevice): UseWords {
    if (lacksPieces) return {button: NO_WORDS, prompt: texts.noPipes};
    if (actionOrNone !== undefined) {
        const keyed = (key: DeviceHint, word: string): string => hintTextFor(key, device) + KEY_GAP + word;
        const words = [keyed(texts.key, actionOrNone), ...shapeOrNone === undefined ? [] : [keyed(texts.shapeKey, shapeOrNone)]];
        return {button: actionOrNone, prompt: device === InputDevice.Touch ? NO_WORDS : words.join(WORDS_GAP)};
    }
    if (missingToolOrNone !== undefined) return {button: NO_WORDS, prompt: texts.needsTool.replace(TOOL_PLACE, missingToolOrNone)};
    return {button: NO_WORDS, prompt: hasJob ? NO_WORDS : texts.noJob};
}

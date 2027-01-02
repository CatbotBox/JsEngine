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
    readonly aboutOrNone: string | undefined;
    readonly shapeOrNone: string | undefined;
    readonly lacksPieces: boolean;
    readonly isBagFull: boolean;
}

export interface UseTexts {
    readonly key: DeviceHint;
    readonly needsTool: string;
    readonly noJob: string;
    readonly noPipes: string;
    readonly bagFull: string;
    readonly shapeKey: DeviceHint;
}

export interface UseWords {
    readonly button: string;
    readonly prompt: string;
}

export function useWordsFor({actionOrNone, aboutOrNone, missingToolOrNone, hasJob, shapeOrNone, lacksPieces, isBagFull}: UseOffer, texts: UseTexts, device: InputDevice): UseWords {
    if (lacksPieces) return {button: NO_WORDS, prompt: texts.noPipes};
    if (actionOrNone !== undefined || aboutOrNone !== undefined) {
        const keyed = (key: DeviceHint, word: string | undefined): readonly string[] => word === undefined || device === InputDevice.Touch ? [] : [hintTextFor(key, device) + KEY_GAP + word];
        return {button: actionOrNone ?? NO_WORDS, prompt: [...keyed(texts.key, actionOrNone), ...aboutOrNone === undefined ? [] : [aboutOrNone], ...keyed(texts.shapeKey, shapeOrNone)].join(WORDS_GAP)};
    }
    if (missingToolOrNone !== undefined) return {button: NO_WORDS, prompt: texts.needsTool.replace(TOOL_PLACE, missingToolOrNone)};
    if (isBagFull) return {button: NO_WORDS, prompt: texts.bagFull};
    return {button: NO_WORDS, prompt: hasJob ? NO_WORDS : texts.noJob};
}

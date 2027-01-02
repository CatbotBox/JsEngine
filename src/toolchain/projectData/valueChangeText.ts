import type {SceneJsonValue} from "../../engine/scene";
import {clippedText} from "../output/textLimits";
import {jsonText} from "./textTree";

const MAX_VALUE_CHARACTERS = 120;

function shownValue(value: SceneJsonValue): string {
    return clippedText(jsonText(value), MAX_VALUE_CHARACTERS);
}

export function valueChangeText(label: string, value: SceneJsonValue, previous: SceneJsonValue): string {
    return `set ${label} = ${shownValue(value)} (was ${shownValue(previous)})`;
}

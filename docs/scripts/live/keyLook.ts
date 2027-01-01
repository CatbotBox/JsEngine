import {lerpPackedRgb} from "@jsengine/engine/animation";
import type {Color} from "@jsengine/engine/rendering";
import {TextColor} from "@jsengine/engine/rendering";
import type {UiRichTextFont} from "@jsengine/engine/ui/richText";
import type {DocsPalette} from "../../generated/resources";
import {hasDarkLetters, lettersOn} from "./liveColour";

export type KeyPlace = "code" | "sentence";

export interface KeyLook {
    readonly font: UiRichTextFont;
    readonly face: TextColor;
    readonly edge: TextColor;
    readonly text: TextColor;
    readonly selection: TextColor;
    readonly faint: TextColor;
    readonly place: KeyPlace;
}

const SELECTION_UNDER_LIGHT_LETTERS = TextColor.hex("#147a5e");
const FAINT_PART = 0.7;

export function valueLook({value, valueEdge, valueText}: Readonly<DocsPalette>, place: KeyPlace): KeyLook {
    return {font: "code", face: value, edge: valueEdge, text: valueText, selection: valueEdge, faint: valueEdge, place};
}

export function pressLook({action, actionEdge, actionText}: Readonly<DocsPalette>): KeyLook {
    return {font: "prose", face: action, edge: actionEdge, text: actionText, selection: actionEdge, faint: actionEdge, place: "sentence"};
}

export function colourLook(look: KeyLook, colour: Color): KeyLook {
    const letters = lettersOn(colour);
    return {
        ...look,
        face: TextColor.packedRgb(colour),
        text: TextColor.packedRgb(letters),
        selection: hasDarkLetters(colour) ? look.edge : SELECTION_UNDER_LIGHT_LETTERS,
        faint: TextColor.packedRgb(lerpPackedRgb(colour, letters, FAINT_PART)),
    };
}

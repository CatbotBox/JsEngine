import {hsvOfRgbInto, parsedHexColor, rgbOfHsv, UiHsvColor} from "@jsengine/engine/ui";
import {Color, hexColorText} from "@jsengine/engine/rendering";
import {contrastOf} from "../look/contrast";

export type TypingMoment = "paused" | "submitted";

const HEX_MARK = "#";
const COMPLETE_DIGITS = 6;
const HUE_PER_STEP = 5 / 360;
const LIGHTNESS_PER_STEP = 0.02;
const NO_HUE = 0;
const GREY = 0;
const DARK_LETTERS = Color.hex("#000000");
const LIGHT_LETTERS = Color.hex("#ffffff");

export function typedColour(text: string, moment: TypingMoment): Color | undefined {
    const typed = text.trim(), digits = typed.startsWith(HEX_MARK) ? typed.slice(HEX_MARK.length) : typed;
    return moment === "paused" && digits.length !== COMPLETE_DIGITS ? undefined : parsedHexColor(HEX_MARK + digits);
}

export function writtenColour(text: string): Color | undefined {
    return text.startsWith(HEX_MARK) ? parsedHexColor(text) : undefined;
}

export function colourText(colour: Color): string {
    return hexColorText(colour);
}

export function hasDarkLetters(ground: Color): boolean {
    return contrastOf(DARK_LETTERS, ground) > contrastOf(LIGHT_LETTERS, ground);
}

export function lettersOn(ground: Color): Color {
    return hasDarkLetters(ground) ? DARK_LETTERS : LIGHT_LETTERS;
}

export class ColourTurn {
    private readonly _parts = new UiHsvColor();
    private _colour: Color | undefined;

    public turned(colour: Color, steps: number): Color {
        const parts = this._parts;
        if (colour !== this._colour) hsvOfRgbInto(parts, colour, NO_HUE, GREY);
        if (parts.saturation === GREY) parts.brightness = Math.max(0, Math.min(1, parts.brightness + steps * LIGHTNESS_PER_STEP));
        else parts.hue += steps * HUE_PER_STEP;
        return this._colour = rgbOfHsv(parts.hue, parts.saturation, parts.brightness);
    }
}

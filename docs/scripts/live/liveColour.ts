import {hexColorText, hsvOfRgbInto, parsedHexColor, rgbOfHsv, UiHsvColor} from "@jsengine/engine/ui";
import {contrastOf} from "../look/contrast";

export type TypingMoment = "paused" | "submitted";

const HEX_MARK = "#";
const COMPLETE_DIGITS = 6;
const HUE_PER_STEP = 5 / 360;
const LIGHTNESS_PER_STEP = 0.02;
const NO_HUE = 0;
const GREY = 0;
const DARK_LETTERS = 0x000000;
const LIGHT_LETTERS = 0xffffff;

export function typedColour(text: string, moment: TypingMoment): number | undefined {
    const typed = text.trim(), digits = typed.startsWith(HEX_MARK) ? typed.slice(HEX_MARK.length) : typed;
    return moment === "paused" && digits.length !== COMPLETE_DIGITS ? undefined : parsedHexColor(HEX_MARK + digits);
}

export function writtenColour(text: string): number | undefined {
    return text.startsWith(HEX_MARK) ? parsedHexColor(text) : undefined;
}

export function colourText(colour: number): string {
    return hexColorText(colour);
}

export function hasDarkLetters(ground: number): boolean {
    return contrastOf(DARK_LETTERS, ground) > contrastOf(LIGHT_LETTERS, ground);
}

export function lettersOn(ground: number): number {
    return hasDarkLetters(ground) ? DARK_LETTERS : LIGHT_LETTERS;
}

export class ColourTurn {
    private readonly _parts = new UiHsvColor();
    private _colour: number | undefined;

    public turned(colour: number, steps: number): number {
        const parts = this._parts;
        if (colour !== this._colour) hsvOfRgbInto(parts, colour, NO_HUE, GREY);
        if (parts.saturation === GREY) parts.brightness = Math.max(0, Math.min(1, parts.brightness + steps * LIGHTNESS_PER_STEP));
        else parts.hue += steps * HUE_PER_STEP;
        return this._colour = rgbOfHsv(parts.hue, parts.saturation, parts.brightness);
    }
}

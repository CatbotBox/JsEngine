import {describe, expect, test} from "../testing/harness";
import {Color} from "./color";
import {hexColorText, rgbOfHexColorText} from "./hexColor";
import {TextColor} from "./textColor";

const ORANGE_TEXT = "#ff8800";
const ORANGE_NUMBER = 16746496;
const ABOVE_RGB = 1 << 24;

describe("Color", () => {
    test("hex reads either letter case and gives the packed number", () => {
        expect([Color.hex(ORANGE_TEXT), Color.hex("#FF8800"), Color.hex("#000000"), Color.hex("#ffffff")].map(Number)).toEqual([ORANGE_NUMBER, ORANGE_NUMBER, Number(Color.BLACK), Number(Color.WHITE)]);
    });

    test("hex refuses anything but six hex digits after the #, naming the text", () => {
        for (const text of ["#", "#fff", "#12345", "#1234567", "#12345g", "#12 456"] as const) expect(() => Color.hex(text)).toThrow(`expected a "#rrggbb" colour, got "${text}"`);
    });

    test("rgb and packedRgb give the colour hex gives", () => {
        expect([Color.rgb(255, 136, 0), Color.packedRgb(ORANGE_NUMBER), Color.packedRgb(ORANGE_NUMBER + ABOVE_RGB)]).toEqual([Color.hex(ORANGE_TEXT), Color.hex(ORANGE_TEXT), Color.hex(ORANGE_TEXT)]);
    });

    test("hexColorText writes back what hex reads, padded and in lower case", () => {
        expect([hexColorText(Color.hex("#FF8800")), hexColorText(Color.hex("#00000a")), hexColorText(Color.BLACK)]).toEqual([ORANGE_TEXT, "#00000a", "#000000"]);
    });

    test("rgbOfHexColorText gives undefined for values that are no colour text", () => {
        expect([rgbOfHexColorText(ORANGE_NUMBER), rgbOfHexColorText("ff8800"), rgbOfHexColorText("0xff8800"), rgbOfHexColorText(undefined)]).toEqual([undefined, undefined, undefined, undefined]);
    });

    test("TextColor.hex and TextColor.packedRgb give the text colour of the same red, green and blue", () => {
        expect([TextColor.hex(ORANGE_TEXT), TextColor.packedRgb(Color.hex(ORANGE_TEXT))]).toEqual([TextColor.rgb(255, 136, 0), TextColor.rgb(255, 136, 0)]);
        expect(() => TextColor.hex("#ff88")).toThrow("#rrggbb");
    });
});

import {describe, expect, test} from "../../testing/harness";
import {colorLuma, hexColorText, hsvOfRgbInto, parsedHexColor, rgbOfHsv, UiHsvColor} from "./uiColorValue";

const RED = 0xFF0000;
const YELLOW = 0xFFFF00;
const GREEN = 0x00FF00;
const CYAN = 0x00FFFF;
const BLUE = 0x0000FF;
const MAGENTA = 0xFF00FF;
const WHITE = 0xFFFFFF;
const BLACK = 0x000000;
const MID_GREY = 0x808080;
const ORANGE = 0xFF8000;
const SIXTH_TURN = 1 / 6;
const ORANGE_GREEN_LEVEL = 0x80 / 0xFF;
const ORANGE_HUE = ORANGE_GREEN_LEVEL * SIXTH_TURN;
const MID_GREY_BRIGHTNESS = 0x80 / 0xFF;
const KEPT_HUE = 0.7;
const KEPT_SATURATION = 0.4;
const CHANNEL_STEP = 15;
const CHANNEL_LIMIT = 0xFF;
const RED_SHIFT = 16;
const GREEN_SHIFT = 8;
const PRECISION_DIGITS = 9;

function hsvOf(rgb: number, fallbackHue = 0, fallbackSaturation = 0): [number, number, number] {
    const hsv = hsvOfRgbInto(new UiHsvColor(), rgb, fallbackHue, fallbackSaturation);
    return [hsv.hue, hsv.saturation, hsv.brightness];
}

describe("colour values", () => {
    test("hue turns through red, yellow, green, cyan, blue and magenta and wraps back to red at a full turn", () => {
        const hues = [0, 1, 2, 3, 4, 5, 6].map(sixths => rgbOfHsv(sixths * SIXTH_TURN, 1, 1));
        expect(hues).toEqual([RED, YELLOW, GREEN, CYAN, BLUE, MAGENTA, RED]);
        expect([rgbOfHsv(-SIXTH_TURN, 1, 1), rgbOfHsv(1 + SIXTH_TURN, 1, 1)]).toEqual([MAGENTA, YELLOW]);
    });

    test("no saturation is grey at the brightness, no brightness is black whatever the hue, and out-of-range fractions clamp", () => {
        expect([rgbOfHsv(KEPT_HUE, 0, 1), rgbOfHsv(KEPT_HUE, 0, MID_GREY_BRIGHTNESS), rgbOfHsv(KEPT_HUE, 1, 0)]).toEqual([WHITE, MID_GREY, BLACK]);
        expect([rgbOfHsv(0, 2, 2), rgbOfHsv(0, -1, -1), rgbOfHsv(Number.NaN, 1, 1)]).toEqual([RED, BLACK, RED]);
    });

    test("rgb converts to hue, saturation and brightness as fractions", () => {
        const [hue, saturation, brightness] = hsvOf(ORANGE);
        expect([hue.toFixed(PRECISION_DIGITS), saturation, brightness]).toEqual([ORANGE_HUE.toFixed(PRECISION_DIGITS), 1, 1]);
        expect(hsvOf(BLUE)).toEqual([4 * SIXTH_TURN, 1, 1]);
    });

    test("black keeps the given hue and saturation, and grey keeps the given hue with no saturation", () => {
        expect(hsvOf(BLACK, KEPT_HUE, KEPT_SATURATION)).toEqual([KEPT_HUE, KEPT_SATURATION, 0]);
        expect(hsvOf(MID_GREY, KEPT_HUE, KEPT_SATURATION)).toEqual([KEPT_HUE, 0, MID_GREY_BRIGHTNESS]);
    });

    test("every colour on a coarse channel grid survives rgb to hsv and back exactly", () => {
        const mismatched: number[] = [];
        for (let red = 0; red <= CHANNEL_LIMIT; red += CHANNEL_STEP) {
            for (let green = 0; green <= CHANNEL_LIMIT; green += CHANNEL_STEP) {
                for (let blue = 0; blue <= CHANNEL_LIMIT; blue += CHANNEL_STEP) {
                    const rgb = (red << RED_SHIFT) | (green << GREEN_SHIFT) | blue;
                    const [hue, saturation, brightness] = hsvOf(rgb);
                    if (rgbOfHsv(hue, saturation, brightness) !== rgb) mismatched.push(rgb);
                }
            }
        }
        expect(mismatched).toEqual([]);
    });

    test("hex text is a lowercase #rrggbb", () => {
        expect([hexColorText(0xABCDEF), hexColorText(BLUE), hexColorText(BLACK)]).toEqual(["#abcdef", "#0000ff", "#000000"]);
    });

    test("hex parsing takes #rgb, rrggbb and #rrggbb in any case, ignoring surrounding spaces", () => {
        expect(["#abc", "#ABC", "abcdef", "#AbCdEf", " #123456 ", "000000"].map(parsedHexColor)).toEqual([0xAABBCC, 0xAABBCC, 0xABCDEF, 0xABCDEF, 0x123456, BLACK]);
    });

    test("hex parsing rejects anything else", () => {
        const rejected = ["", "#", "abc", "#abcd", "#ggg", "12345", "#1234567", "0x123456", "#12 456", "red"];
        expect(rejected.map(parsedHexColor)).toEqual(rejected.map(() => undefined));
    });

    test("luma is 0 for black, 1 for white and weighs green over red over blue", () => {
        expect([colorLuma(BLACK), colorLuma(WHITE)]).toEqual([0, 1]);
        expect(colorLuma(GREEN) > colorLuma(RED) && colorLuma(RED) > colorLuma(BLUE)).toBe(true);
    });
});

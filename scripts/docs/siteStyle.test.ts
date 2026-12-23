import {describe, expect, test} from "../../src/engine/testing/harness";
import {siteStyle} from "./siteScriptBundle";

const COLOUR_PAIR = /--([\w-]+): light-dark\(#([\da-f]{6}), #([\da-f]{6})\);/g;
const LEAST_CONTRAST = 4.5;
const CHANNEL_POSITIONS = [0, 2, 4];
const CHANNEL_DIGITS = 2;
const HEX_BASE = 16;
const FULL_CHANNEL = 255;
const SRGB_LINEAR_LIMIT = 0.04045;
const SRGB_LINEAR_SLOPE = 12.92;
const SRGB_OFFSET = 0.055;
const SRGB_EXPONENT = 2.4;
const LUMINANCE_WEIGHTS = [0.2126, 0.7152, 0.0722];
const CONTRAST_FLARE = 0.05;
const TEXT_ON_BACKGROUND: readonly (readonly [string, string])[] = [
    ["text", "page"], ["text", "raised"], ["text", "line"],
    ["quiet", "page"], ["quiet", "raised"],
    ["accent", "page"],
    ["link", "page"], ["link", "raised"],
    ["code-comment", "raised"], ["code-keyword", "raised"], ["code-string", "raised"], ["code-number", "raised"],
];

function luminance(hex: string): number {
    return CHANNEL_POSITIONS.map(at => {
        const channel = parseInt(hex.slice(at, at + CHANNEL_DIGITS), HEX_BASE) / FULL_CHANNEL;
        return channel <= SRGB_LINEAR_LIMIT ? channel / SRGB_LINEAR_SLOPE : ((channel + SRGB_OFFSET) / (1 + SRGB_OFFSET)) ** SRGB_EXPONENT;
    }).reduce((sum, channel, index) => sum + channel * LUMINANCE_WEIGHTS[index], 0);
}

function contrast(first: string, second: string): number {
    const [darker, lighter] = [luminance(first), luminance(second)].sort((a, b) => a - b);
    return (lighter + CONTRAST_FLARE) / (darker + CONTRAST_FLARE);
}

describe("site style", () => {
    test("text has a contrast of at least 4.5 to 1 on its background, light and dark", () => {
        const colours = new Map([...siteStyle().matchAll(COLOUR_PAIR)].map(([, name, light, dark]) => [name, {light, dark}]));
        const tooFaint = TEXT_ON_BACKGROUND.flatMap(([text, background]) => (["light", "dark"] as const).flatMap(theme => {
            const found = contrast(colours.get(text)![theme], colours.get(background)![theme]);
            return found < LEAST_CONTRAST ? [`${theme} ${text} on ${background}: ${found.toFixed(2)}`] : [];
        }));
        expect(tooFaint).toEqual([]);
    });
});

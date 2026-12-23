import {describe, expect, test} from "../../src/engine/testing/harness";
import {siteStyle} from "./siteScriptBundle";
import {contrast, LEAST_CONTRAST} from "./testing/contrast";

const COLOUR_PAIR = /--([\w-]+): light-dark\(#([\da-f]{6}), #([\da-f]{6})\);/g;
const TEXT_ON_BACKGROUND: readonly (readonly [string, string])[] = [
    ["text", "page"], ["text", "raised"], ["text", "line"],
    ["quiet", "page"], ["quiet", "raised"],
    ["accent", "page"],
    ["link", "page"], ["link", "raised"],
    ["code-comment", "raised"], ["code-keyword", "raised"], ["code-string", "raised"], ["code-number", "raised"],
];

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

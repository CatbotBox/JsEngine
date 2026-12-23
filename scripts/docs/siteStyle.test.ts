import {readFileSync} from "fs";
import {join} from "path";
import {describe, expect, test} from "../../src/engine/testing/harness";
import {DOCS_FOLDER} from "./docsFiles";
import {siteStyle} from "./siteScriptBundle";
import {contrast, LEAST_CONTRAST} from "./testing/contrast";

type Theme = "light" | "dark";
type Palette = Readonly<Record<string, string>>;

const COLOUR_PAIR = /--([\w-]+): light-dark\((#[\da-f]{6}), (#[\da-f]{6})\);/g;
const HYPHENED_LETTER = /-(\w)/g;
const THEMES: readonly Theme[] = ["light", "dark"];
const READER_COLOURS_FILE = "assets/colours.asset.json";
const TEXT_ON_BACKGROUND: readonly (readonly [string, string])[] = [
    ["text", "page"], ["text", "raised"], ["text", "hovered"],
    ["strong", "page"],
    ["quiet", "page"], ["quiet", "raised"], ["quiet", "hovered"],
    ["link", "page"], ["link", "raised"],
    ["marked", "raised"],
    ["comment", "raised"], ["keyword", "raised"], ["string", "raised"], ["number", "raised"],
    ["actionText", "action"],
];

function siteColours(): ReadonlyMap<string, Readonly<Record<Theme, string>>> {
    return new Map([...siteStyle().matchAll(COLOUR_PAIR)].map(([, name, light, dark]) => [name.replace(HYPHENED_LETTER, (_, letter: string) => letter.toUpperCase()), {light, dark}]));
}

function readerColours(): Readonly<Record<Theme, Palette>> {
    return (JSON.parse(readFileSync(join(DOCS_FOLDER, READER_COLOURS_FILE), "utf8")) as {readonly fields: Record<Theme, Palette>}).fields;
}

describe("site style", () => {
    test("text has a contrast of at least 4.5 to 1 on its background, light and dark", () => {
        const colours = siteColours();
        const tooFaint = TEXT_ON_BACKGROUND.flatMap(([text, background]) => THEMES.flatMap(theme => {
            const found = contrast(colours.get(text)![theme].slice(1), colours.get(background)![theme].slice(1));
            return found < LEAST_CONTRAST ? [`${theme} ${text} on ${background}: ${found.toFixed(2)}`] : [];
        }));
        expect(tooFaint).toEqual([]);
    });

    test("the colours are those of the interactive version", () => {
        const reader = readerColours(), colours = siteColours();
        expect(colours.size).toBeGreaterThan(0);
        for (const theme of THEMES) {
            const names = [...colours.keys()];
            expect(Object.fromEntries(names.map(name => [name, colours.get(name)![theme]]))).toEqual(Object.fromEntries(names.map(name => [name, reader[theme][name]])));
        }
    });
});

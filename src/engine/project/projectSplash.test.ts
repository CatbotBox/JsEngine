import {describe, expect, test} from "../testing/harness";
import {validateProjectManifest} from "./projectManifest";
import type {ProjectManifestValidation} from "./projectManifest";
import {DEFAULT_SPLASH_DURATION_MS} from "./projectSplash";

const BASE = {name: "Game", entry: "src/game.ts"};
const LOGO = "art/logo.png";
const EXISTING = (path: string) => path === BASE.entry || path === LOGO;
const SHORT_MS = 500;
const LONG_MS = 10000;
const TOO_SHORT_MS = 499;
const TOO_LONG_MS = 10001;
const DEFAULTS = {durationMs: DEFAULT_SPLASH_DURATION_MS, skippable: true};

function validated(splash: unknown): ProjectManifestValidation {
    return validateProjectManifest(JSON.stringify({...BASE, splash}), EXISTING);
}

function problems(splash: unknown): readonly string[] {
    const validation = validated(splash);
    return validation.ok ? [] : validation.problems;
}

describe("validateProjectManifest splash", () => {
    test("leaving it out or false shows no splash, and true shows the credit with the defaults", () => {
        expect(validateProjectManifest(JSON.stringify(BASE), EXISTING)).toEqual({ok: true, manifest: BASE});
        expect(validated(false)).toEqual({ok: true, manifest: BASE});
        expect(validated(true)).toEqual({ok: true, manifest: {...BASE, splash: DEFAULTS}});
        expect(validated({})).toEqual({ok: true, manifest: {...BASE, splash: DEFAULTS}});
    });

    test("an object comes back normalised with the defaults filled in", () => {
        expect(validated({image: " ./art\\logo.png ", text: " Studio "})).toEqual({ok: true, manifest: {...BASE, splash: {image: LOGO, text: "Studio", ...DEFAULTS}}});
        expect(validated({durationMs: SHORT_MS, skippable: false})).toEqual({ok: true, manifest: {...BASE, splash: {durationMs: SHORT_MS, skippable: false}}});
        expect(validated({text: "Studio", durationMs: LONG_MS})).toEqual({ok: true, manifest: {...BASE, splash: {text: "Studio", durationMs: LONG_MS, skippable: true}}});
    });

    test("any other value is named with the forms it may take", () => {
        const shape = `true, false or an object {"image"?, "text"?, "durationMs"?, "skippable"?}`;
        expect(problems("yes")).toEqual([`"splash" must be ${shape} when present, got "yes"`]);
        expect(problems([])).toEqual([`"splash" must be ${shape} when present, got []`]);
        expect(problems(null)).toEqual([`"splash" must be ${shape} when present, got null`]);
    });

    test("unknown fields and every bad setting are named", () => {
        expect(problems({colour: "red", text: " ", durationMs: TOO_SHORT_MS, skippable: "no"})).toEqual([
            `"splash.colour" is not a splash setting; the settings are image, text, durationMs, skippable`,
            `"splash.text" must be a non-empty string, got " "`,
            `"splash.durationMs" must be a number of milliseconds from 500 to 10000, got 499`,
            `"splash.skippable" must be true or false, got "no"`,
        ]);
        expect(problems({durationMs: TOO_LONG_MS})).toEqual([`"splash.durationMs" must be a number of milliseconds from 500 to 10000, got 10001`]);
        expect(problems({durationMs: "2000"})).toEqual([`"splash.durationMs" must be a number of milliseconds from 500 to 10000, got "2000"`]);
    });

    test("the image must be a decodable image inside the project that exists", () => {
        expect(problems({image: ""})).toEqual([`"splash.image" must be a non-empty string path, got ""`]);
        expect(problems({image: "../logo.png"})).toEqual([`"splash.image" "../logo.png" must be a relative path that stays inside the project folder`]);
        expect(problems({image: "art/logo.gif"})).toEqual([`"splash.image" "art/logo.gif" must name a .png, .jpg, .jpeg, .ppm, .pattern.json image`]);
        expect(problems({image: "art/missing.png"})).toEqual([`"splash.image" names art/missing.png, which does not exist in the project folder`]);
        expect(validateProjectManifest(JSON.stringify({...BASE, splash: {image: "art/unchecked.PNG"}}))).toEqual({ok: true, manifest: {...BASE, splash: {image: "art/unchecked.PNG", ...DEFAULTS}}});
    });
});

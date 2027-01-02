import {describe, expect, test} from "../../../engine/testing/harness";
import {codePlacesIn, codeProblemOf} from "./codePlaces";

describe("places in code named by messages", () => {
    test("type errors and build errors name their file, line and column", () => {
        expect(codeProblemOf("scripts/my game/player.ts:3:7 Type 'a' is not 'b'")).toEqual({path: "scripts/my game/player.ts", line: 2, column: 6, message: "Type 'a' is not 'b'"});
        expect(codeProblemOf("scripts/player.ts:3:7: Could not resolve")).toEqual({path: "scripts/player.ts", line: 2, column: 6, message: "Could not resolve"});
        expect(codeProblemOf("scripts/player.ts:3 ';' expected")?.column).toBe(0);
    });

    test("stack lines name a place inside brackets or after a space", () => {
        expect(codePlacesIn("    at update (scripts/player.ts:12:9)")).toEqual([{path: "scripts/player.ts", line: 11, column: 8}]);
        expect(codePlacesIn("    at scripts/player.ts:12:9")).toEqual([{path: "scripts/player.ts", line: 11, column: 8}]);
    });

    test("other texts name nothing", () => {
        expect([codePlacesIn("loaded level 3:4"), codeProblemOf("12:30 o'clock")]).toEqual([[], undefined]);
    });
});

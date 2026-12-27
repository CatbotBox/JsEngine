import {describe, expect, test} from "../testing/harness";
import {isSamePlayer, PLAYER_NAME_MAX_CHARACTERS, playerNameOf, typedPlayerName} from "./playerName";

describe("player names", () => {
    test("keep accents, and join a letter with its separate accent", () => {
        expect(playerNameOf("Zoë Łukasz")).toBe("Zoë Łukasz");
        expect(playerNameOf("Zoe\u0308")).toBe("Zo\u00EB");
    });

    test("differ in more than upper and lower case for two players", () => {
        expect([isSamePlayer("Mia", "mia"), isSamePlayer("ZOË", "zoë"), isSamePlayer("Mia", "Mya")]).toEqual([true, true, false]);
    });

    test("lose markup, control characters, emoji and text direction characters", () => {
        expect(playerNameOf("<b>Mia</b>")).toBe("bMiab");
        expect(playerNameOf("M\u0000i\u0007a\u200B")).toBe("Mia");
        expect(playerNameOf("Mia \u{1F600} B")).toBe("Mia B");
        expect(playerNameOf("\u202EaiM\u2066")).toBe("aiM");
    });

    test("are trimmed, have single spaces and at most 12 characters", () => {
        expect(playerNameOf("  Mia \t\n B  ")).toBe("Mia B");
        expect(playerNameOf("abcdefghijklmnop")).toBe("abcdefghijkl");
        expect(playerNameOf("abcdefghijk lmno")).toBe("abcdefghijk");
        expect(playerNameOf("ë".repeat(PLAYER_NAME_MAX_CHARACTERS + 1))).toBe("ë".repeat(PLAYER_NAME_MAX_CHARACTERS));
    });

    test("need a letter or digit", () => {
        expect(["", "   ", "...", "-_-", "\u{1F600}"].map(playerNameOf)).toEqual([undefined, undefined, undefined, undefined, undefined]);
    });

    test("keep the space being typed", () => {
        expect(typedPlayerName(" Mia ")).toBe("Mia ");
    });
});

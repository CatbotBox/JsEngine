import {describe, expect, test} from "../testing/harness";
import {COLUMN_METRICS} from "../ui/text/textMetrics";
import type {UiTextMetrics} from "../ui/text/textMetrics";
import {lineWidthUnits} from "../ui/text/textColumns";
import {fittedTeamName} from "./fittedTeamName";

const WIDE = "W";
const PROSE_METRICS: UiTextMetrics = {caretUnits: 0.2, advanceOf: codePoint => String.fromCodePoint(codePoint) === WIDE ? 1.7 : 0.6};
const WIDE_TEAM = Array.from({length: 4}, () => WIDE.repeat(12)).join(", ");
const LIST_UNITS = 36;

describe("a team's name in a list", () => {
    test("stays whole where it fits", () => {
        expect(fittedTeamName("Tom, Mia, Zoë B", 15, COLUMN_METRICS)).toBe("Tom, Mia, Zoë B");
        expect(fittedTeamName("Mia", 3, COLUMN_METRICS)).toBe("Mia");
    });

    test("shows a part of every player when it is too long", () => {
        expect(fittedTeamName(WIDE_TEAM, LIST_UNITS, COLUMN_METRICS)).toBe("WWWWWW…, WWWWWW…, WWWWWW…, WWWWWW…");
    });

    test("keeps short names whole and gives their room to the long ones", () => {
        expect(fittedTeamName("Tom, WWWWWWWWWWWW, Al, MMMMMMMMMMMM", 27, COLUMN_METRICS)).toBe("Tom, WWWWWWW…, Al, MMMMMMM…");
    });

    test("cuts between letters, without a space before the dots", () => {
        expect(fittedTeamName("Anna Bertha, Christopher", 14, COLUMN_METRICS)).toBe("Anna…, Chris…");
        expect(fittedTeamName("Łukasz Ñandú, Åsa", 9, COLUMN_METRICS)).toBe("Łuk…, Åsa");
    });

    test("is measured in the font it is drawn with", () => {
        const shown = fittedTeamName(WIDE_TEAM, LIST_UNITS, PROSE_METRICS);
        expect(shown).toBe("WWWW…, WWWW…, WWWW…, WWWW…");
        expect(lineWidthUnits(shown, PROSE_METRICS) <= LIST_UNITS).toBe(true);
        expect(fittedTeamName("Christopher, Bartholomew, Maximiliana", LIST_UNITS, PROSE_METRICS)).toBe("Christopher, Bartholomew, Maximiliana");
    });

    test("is dots alone where there is no room", () => {
        expect(fittedTeamName("Tom, Mia", 0, COLUMN_METRICS)).toBe("…, …");
    });
});

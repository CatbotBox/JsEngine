import {describe, expect, test} from "../../src/engine/testing/harness";
import {colourText, ColourTurn, lettersOn, typedColour} from "../../docs/scripts/live/liveColour";
import {contrastOf} from "../../docs/scripts/look/contrast";
import {LEAST_CONTRAST} from "./testing/contrast";

const STEPS_AROUND = 72;
const GROUNDS = [0x000000, 0xffffff, 0x767676, 0x777777, 0x757575, 0xff0000, 0x00ff00, 0x0000ff, 0x35d0a5, 0xb05a5a];

describe("a colour that is typed", () => {
    test("is taken after a pause once it has six digits, and on Enter also with three", () => {
        for (const text of ["#ff8800", "FF8800", "  #Ff8800 "]) expect([text, typedColour(text, "paused"), typedColour(text, "submitted")]).toEqual([text, 0xff8800, 0xff8800]);
        for (const text of ["#f80", "f80", " F80 "]) expect([text, typedColour(text, "paused"), typedColour(text, "submitted")]).toEqual([text, undefined, 0xff8800]);
        for (const text of ["", "#", "#ff880", "#ff88001", "##f80", "orange", "#ff 880", "-ff880"]) expect([text, typedColour(text, "paused"), typedColour(text, "submitted")]).toEqual([text, undefined, undefined]);
    });
});

describe("turning a colour", () => {
    test("goes around the hues in small steps and comes back to the very colour", () => {
        const turn = new ColourTurn(), seen = new Set<number>();
        let colour = 0x3a7f52;
        for (let step = 0; step < STEPS_AROUND; step++) seen.add(colour = turn.turned(colour, 1));
        expect([seen.size, colourText(colour)]).toEqual([STEPS_AROUND, "#3a7f52"]);
        expect(colourText(new ColourTurn().turned(0xff0000, STEPS_AROUND / 3))).toBe("#00ff00");
    });

    test("makes a grey lighter or darker, black and white too", () => {
        const turn = new ColourTurn();
        expect(colourText(turn.turned(turn.turned(0x808080, 5), -5))).toBe("#808080");
        expect(turn.turned(0x808080, 1)).toBeGreaterThan(0x808080);
        expect([turn.turned(0x000000, -1), turn.turned(0xffffff, 1)]).toEqual([0x000000, 0xffffff]);
        expect(turn.turned(0x000000, 1)).toBeGreaterThan(0);
    });
});

describe("the letters on a colour", () => {
    test("can be read on any ground", () => {
        expect(GROUNDS.filter(ground => contrastOf(lettersOn(ground), ground) < LEAST_CONTRAST)).toEqual([]);
        expect([lettersOn(0xffff00), lettersOn(0x000080)]).toEqual([0x000000, 0xffffff]);
    });
});

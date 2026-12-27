import {describe, expect, test} from "../../src/engine/testing/harness";
import {colourText, ColourTurn, lettersOn, typedColour} from "../../docs/scripts/live/liveColour";
import {Color} from "../../src/engine/rendering";
import {contrastOf} from "../../docs/scripts/look/contrast";
import {LEAST_CONTRAST} from "./testing/contrast";

const STEPS_AROUND = 72;
const GROUNDS = [Color.hex("#000000"), Color.hex("#ffffff"), Color.hex("#767676"), Color.hex("#777777"), Color.hex("#757575"), Color.hex("#ff0000"), Color.hex("#00ff00"), Color.hex("#0000ff"), Color.hex("#35d0a5"), Color.hex("#b05a5a")];

describe("a colour that is typed", () => {
    test("is taken after a pause once it has six digits, and on Enter also with three", () => {
        for (const text of ["#ff8800", "FF8800", "  #Ff8800 "]) expect([text, typedColour(text, "paused"), typedColour(text, "submitted")]).toEqual([text, Color.hex("#ff8800"), Color.hex("#ff8800")]);
        for (const text of ["#f80", "f80", " F80 "]) expect([text, typedColour(text, "paused"), typedColour(text, "submitted")]).toEqual([text, undefined, Color.hex("#ff8800")]);
        for (const text of ["", "#", "#ff880", "#ff88001", "##f80", "orange", "#ff 880", "-ff880"]) expect([text, typedColour(text, "paused"), typedColour(text, "submitted")]).toEqual([text, undefined, undefined]);
    });
});

describe("turning a colour", () => {
    test("goes around the hues in small steps and comes back to the very colour", () => {
        const turn = new ColourTurn(), seen = new Set<number>();
        let colour = Color.hex("#3a7f52");
        for (let step = 0; step < STEPS_AROUND; step++) seen.add(colour = turn.turned(colour, 1));
        expect([seen.size, colourText(colour)]).toEqual([STEPS_AROUND, "#3a7f52"]);
        expect(colourText(new ColourTurn().turned(Color.hex("#ff0000"), STEPS_AROUND / 3))).toBe("#00ff00");
    });

    test("makes a grey lighter or darker, black and white too", () => {
        const turn = new ColourTurn();
        expect(colourText(turn.turned(turn.turned(Color.hex("#808080"), 5), -5))).toBe("#808080");
        expect(turn.turned(Color.hex("#808080"), 1)).toBeGreaterThan(Color.hex("#808080"));
        expect([turn.turned(Color.hex("#000000"), -1), turn.turned(Color.hex("#ffffff"), 1)]).toEqual([Color.hex("#000000"), Color.hex("#ffffff")]);
        expect(turn.turned(Color.hex("#000000"), 1)).toBeGreaterThan(0);
    });
});

describe("the letters on a colour", () => {
    test("can be read on any ground", () => {
        expect(GROUNDS.filter(ground => contrastOf(lettersOn(ground), ground) < LEAST_CONTRAST)).toEqual([]);
        expect([lettersOn(Color.hex("#ffff00")), lettersOn(Color.hex("#000080"))]).toEqual([Color.hex("#000000"), Color.hex("#ffffff")]);
    });
});

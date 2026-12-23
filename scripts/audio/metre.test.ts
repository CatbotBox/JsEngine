import {describe, expect, test} from "../../src/engine/testing/harness";
import {WOOD_BAR} from "./instruments/glassAndWood";
import {COMMON_TIME, groupedMetre} from "./metre";
import {RENDER_RATE_HZ} from "./renderRate";
import {SongArranger} from "./songArranger";
import {melody} from "./songParts";

const EIGHTHS_PER_MINUTE_IN_QUARTERS = 120;
const SEVEN_EIGHT = groupedMetre(4, [4, 4, 6]);

function tune(bar: string): SongArranger {
    return new SongArranger({beatsPerMinute: EIGHTHS_PER_MINUTE_IN_QUARTERS, seed: 1, metre: SEVEN_EIGHT, tracks: {wood: {voice: WOOD_BAR}}, kit: {}, sections: [{chords: ["E", "E"], parts: [melody("wood", [bar])]}]});
}

describe("metre", () => {
    test("common time leans on the bar, the half bar and the beats", () => {
        expect(COMMON_TIME.accents.slice(0, 9)).toEqual([1, 0.77, 0.84, 0.77, 0.9, 0.77, 0.84, 0.77, 0.95]);
    });

    test("a grouped metre leans on the start of every group", () => {
        expect(SEVEN_EIGHT.stepsPerBar).toBe(14);
        expect(SEVEN_EIGHT.accents.map((accent, step) => accent > 0.9 ? step : -1).filter(step => step >= 0)).toEqual([0, 4, 8]);
    });

    test("a bar of seven eighths lasts three and a half beats", () => {
        expect(tune("E5 . . . B5 . . . E5 . . . . .").length).toBe(2 * 1.75 * RENDER_RATE_HZ);
    });

    test("a bar of another length is refused", () => {
        expect(() => tune("E5 . . . B5 . . . E5 . . . . . . .")).toThrow("16 steps, not 14");
    });
});

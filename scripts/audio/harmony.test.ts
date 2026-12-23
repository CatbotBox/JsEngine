import {describe, expect, test} from "../../src/engine/testing/harness";
import {closeVoicing, harmonyBelow, harmonyNamed} from "./harmony";
import {midiOf} from "./musicNotation";

describe("harmonyNamed", () => {
    test("reads qualities and slash basses", () => {
        expect(harmonyNamed("Am7").pitchClasses).toEqual([9, 0, 4, 7]);
        expect(harmonyNamed("Fmaj7").pitchClasses).toEqual([5, 9, 0, 4]);
        expect(harmonyNamed("C/E").bassMidi % 12).toBe(4);
        expect(() => harmonyNamed("H7")).toThrow("is not a chord symbol");
    });

    test("a voicing stays within an octave around its centre", () => {
        const voicing = closeVoicing(harmonyNamed("G7"), 62);
        expect(voicing.length).toBe(4);
        expect(Math.min(...voicing) >= 56 && Math.max(...voicing) < 68).toBe(true);
    });

    test("the harmony voice is the nearest chord tone at least a third below", () => {
        expect(harmonyBelow(midiOf("G5"), harmonyNamed("C"))).toBe(midiOf("E5"));
        expect(harmonyBelow(midiOf("D5"), harmonyNamed("Am"))).toBe(midiOf("A4"));
    });
});

import {describe, expect, test} from "../../src/engine/testing/harness";
import {RENDER_RATE_HZ} from "./renderRate";
import {toneLevel} from "./toneLevel";
import {SAW_WAVE, tableSample} from "./wavetable";

const NOTE_HZ = 3100;

function sawNote(hz: number): Float32Array {
    const table = SAW_WAVE.tableFor(hz);
    return Float32Array.from({length: RENDER_RATE_HZ / 2}, (_, i) => tableSample(table, i * hz / RENDER_RATE_HZ % 1));
}

describe("saw wave", () => {
    test("keeps its harmonics and folds nothing back below the note", () => {
        const samples = sawNote(NOTE_HZ), fundamental = toneLevel(samples, NOTE_HZ);
        expect(toneLevel(samples, 2 * NOTE_HZ) / fundamental).toBeCloseTo(0.5, 1);
        for (let harmonic = 8; harmonic < 20; harmonic++) {
            const foldedHz = Math.abs(harmonic * NOTE_HZ - RENDER_RATE_HZ);
            expect(toneLevel(samples, foldedHz) / fundamental).toBeLessThan(0.002);
        }
    });
});

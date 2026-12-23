import {describe, expect, test} from "@jsengine/engine/testing";
import {sectorOfWave} from "./skyPlacement";

const WAVES_PER_SECTOR = 5;
const SECTORS = 3;

describe("sectorOfWave", () => {
    test("a sector lasts its number of waves", () => {
        expect([1, 5, 6, 10, 11].map(wave => sectorOfWave(wave, WAVES_PER_SECTOR, SECTORS))).toEqual([0, 0, 1, 1, 2]);
    });

    test("the title, before the first wave, shows the first sector", () => {
        expect(sectorOfWave(0, WAVES_PER_SECTOR, SECTORS)).toBe(0);
    });

    test("the sectors repeat after the last", () => {
        expect(sectorOfWave(16, WAVES_PER_SECTOR, SECTORS)).toBe(0);
    });
});

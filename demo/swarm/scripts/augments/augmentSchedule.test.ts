import {describe, expect, test} from "@jsengine/engine/testing";
import {SwarmConfig} from "../../generated/resources";
import {augmentPicksAfterWave} from "./augmentSchedule";

const FIRST_WAVE = 1;
const FRONT_LOADED_WAVES = [1, 2, 3];
const UNORDERED_WAVES = [3, 1];
const NO_LISTED_WAVES: number[] = [];
const EVERY_SECOND_WAVE = 2;
const EVERY_THIRD_WAVE = 3;
const NO_CADENCE = 0;
const BOSS_EVERY_FIFTH_WAVE = 5;
const NO_BOSSES = 0;
const ONE_BONUS_PICK = 1;
const THROUGH_THIRD_BOSS = 15;
const THROUGH_WAVE_EIGHT = 8;
const THROUGH_WAVE_TEN = 10;

function scheduleConfig(pickAfterWaves: readonly number[], everyWaves: number, bossEveryWaves: number): SwarmConfig {
    const config = new SwarmConfig();
    config.augments.pickAfterWaves = [...pickAfterWaves];
    config.augments.everyWaves = everyWaves;
    config.bosses.everyWaves = bossEveryWaves;
    config.bosses.bonusAugmentPicks = ONE_BONUS_PICK;
    return config;
}

function picksThroughWave(config: SwarmConfig, lastWave: number): number[] {
    return Array.from({length: lastWave}, (_, index) => augmentPicksAfterWave(config, index + FIRST_WAVE));
}

describe("augment schedule", () => {
    test("picks after waves 1, 2 and 3, then every second wave after the last listed one, plus a bonus pick after each boss", () => {
        const config = scheduleConfig(FRONT_LOADED_WAVES, EVERY_SECOND_WAVE, BOSS_EVERY_FIFTH_WAVE);
        expect(picksThroughWave(config, THROUGH_THIRD_BOSS)).toEqual([1, 1, 1, 0, 2, 0, 1, 0, 1, 1, 1, 0, 1, 0, 2]);
    });

    test("with no listed waves the cadence counts from the start of the run", () => {
        expect(picksThroughWave(scheduleConfig(NO_LISTED_WAVES, EVERY_SECOND_WAVE, NO_BOSSES), THROUGH_WAVE_EIGHT)).toEqual([0, 1, 0, 1, 0, 1, 0, 1]);
    });

    test("without a cadence only the listed waves and the bosses give picks", () => {
        expect(picksThroughWave(scheduleConfig(FRONT_LOADED_WAVES, NO_CADENCE, BOSS_EVERY_FIFTH_WAVE), THROUGH_WAVE_TEN)).toEqual([1, 1, 1, 0, 1, 0, 0, 0, 0, 1]);
    });

    test("the cadence starts after the latest listed wave whatever the list order", () => {
        expect(picksThroughWave(scheduleConfig(UNORDERED_WAVES, EVERY_THIRD_WAVE, NO_BOSSES), THROUGH_WAVE_TEN)).toEqual([1, 0, 1, 0, 0, 1, 0, 0, 1, 0]);
    });
});

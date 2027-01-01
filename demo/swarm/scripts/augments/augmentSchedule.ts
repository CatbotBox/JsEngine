import type {AugmentsConfig, SwarmConfig} from "../../generated/resources";
import {isBossWave} from "../bosses/bossWaves";

const NO_CADENCE = 0;
const BEFORE_ANY_WAVE = 0;
const NO_PICKS = 0;
const ONE_PICK = 1;

function lastListedPickWave(augments: AugmentsConfig): number {
    return augments.pickAfterWaves.reduce((last, wave) => Math.max(last, wave), BEFORE_ANY_WAVE);
}

export function scheduledPickAfter(augments: AugmentsConfig, clearedWave: number): boolean {
    if (augments.pickAfterWaves.includes(clearedWave)) return true;
    const cadenceStart = lastListedPickWave(augments);
    return augments.everyWaves > NO_CADENCE && clearedWave > cadenceStart && (clearedWave - cadenceStart) % augments.everyWaves === 0;
}

export function augmentPicksAfterWave(config: SwarmConfig, clearedWave: number): number {
    const scheduled = scheduledPickAfter(config.augments, clearedWave) ? ONE_PICK : NO_PICKS;
    const bossBonus = isBossWave(config.bosses, clearedWave) ? config.bosses.bonusAugmentPicks : NO_PICKS;
    return scheduled + bossBonus;
}

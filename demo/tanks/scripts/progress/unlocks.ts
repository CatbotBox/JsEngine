import {UnlockKind} from "../../generated/resources";
import type {TanksConfig, UnlockCondition} from "../../generated/resources";
import {TANKS_CONFIG_FILE} from "../session";
import type {TanksUnlocks} from "./saveDocuments";

const ANY_DIFFICULTY = "";
const NOT_FOUND = -1;
const NO_WAVE = 0;

export function startsUnlocked(condition: Readonly<UnlockCondition>): boolean {
    return condition.kind === UnlockKind.Unlocked;
}

export function unlockConditionMet(condition: Readonly<UnlockCondition>, clearedDifficulty: string): boolean {
    switch (condition.kind) {
        case UnlockKind.Unlocked:
            return true;
        case UnlockKind.ClearCampaign:
            return condition.difficulty === ANY_DIFFICULTY || condition.difficulty === clearedDifficulty;
    }
}

export function survivalConditionMet(condition: Readonly<UnlockCondition>, survivedDifficulty: string, reachedWave: number): boolean {
    if (condition.kind !== UnlockKind.ClearCampaign || condition.reachWave <= NO_WAVE || reachedWave < condition.reachWave) return false;
    return condition.difficulty === ANY_DIFFICULTY || condition.difficulty === survivedDifficulty;
}

export function isDifficultyUnlocked(config: TanksConfig, unlocks: TanksUnlocks, index: number): boolean {
    const difficulty = config.difficulties[index];
    return difficulty !== undefined && (startsUnlocked(difficulty.unlock) || unlocks.difficulties.has(difficulty.name));
}

export function startingDifficultyOf(config: TanksConfig): number {
    const first = config.difficulties.findIndex(difficulty => startsUnlocked(difficulty.unlock));
    if (first === NOT_FOUND) throw new Error(`TanksConfig.difficulties has no entry whose unlock kind is Unlocked: start at least one unlocked in ${TANKS_CONFIG_FILE}`);
    return first;
}

export function olderSavesDifficultyOf(config: TanksConfig): number {
    const index = config.difficulties.findIndex(difficulty => difficulty.name === config.olderSavesDifficulty);
    if (index === NOT_FOUND) throw new Error(`TanksConfig.olderSavesDifficulty is "${config.olderSavesDifficulty}", which TanksConfig.difficulties does not list: fix it in ${TANKS_CONFIG_FILE}`);
    return index;
}

export function unlockedDifficultyUpTo(config: TanksConfig, unlocks: TanksUnlocks, chosen: number): number {
    const hardest = config.difficulties.findLastIndex((_, index) => index <= chosen && isDifficultyUnlocked(config, unlocks, index));
    return hardest === NOT_FOUND ? startingDifficultyOf(config) : hardest;
}

export function checkUnlockConditions(config: TanksConfig): void {
    startingDifficultyOf(config);
    const names = new Set(config.difficulties.map(difficulty => difficulty.name));
    for (const difficulty of config.difficulties) {
        const named = difficulty.unlock.difficulty;
        if (difficulty.unlock.kind === UnlockKind.ClearCampaign && named !== ANY_DIFFICULTY && !names.has(named)) {
            throw new Error(`"${difficulty.name}" unlocks by clearing the campaign on "${named}", which TanksConfig.difficulties does not list: fix it in ${TANKS_CONFIG_FILE}`);
        }
    }
}

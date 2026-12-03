import {UnlockKind} from "../../generated/config";
import type {BossKind, SwarmConfig, UnlockCondition} from "../../generated/config";
import {SWARM_CONFIG_FILE} from "../session";
import type {SwarmUnlocks} from "./saveDocuments";

export interface UnlockObservation {
    playing: boolean;
    wave: number;
    difficulty: string;
    readonly defeatedBosses: Set<BossKind>;
}

interface Unlockable {
    readonly name: string;
    readonly unlock: UnlockCondition;
}

const ANY_DIFFICULTY = "";
const NOT_FOUND = -1;

export function startsUnlocked(condition: Readonly<UnlockCondition>): boolean {
    return condition.kind === UnlockKind.Unlocked;
}

export function unlockConditionMet(condition: Readonly<UnlockCondition>, seen: UnlockObservation): boolean {
    switch (condition.kind) {
        case UnlockKind.Unlocked:
            return true;
        case UnlockKind.ReachWave:
            return seen.playing && seen.wave >= condition.wave;
        case UnlockKind.ClearWave:
            return seen.playing && seen.wave > condition.wave && (condition.difficulty === ANY_DIFFICULTY || condition.difficulty === seen.difficulty);
        case UnlockKind.DefeatBoss:
            return seen.defeatedBosses.has(condition.boss);
    }
}

function unlocked(option: Unlockable | undefined, names: ReadonlySet<string>): boolean {
    return option !== undefined && (startsUnlocked(option.unlock) || names.has(option.name));
}

export function isShipUnlocked(config: SwarmConfig, unlocks: SwarmUnlocks, model: number): boolean {
    return unlocked(config.shipModels[model], unlocks.ships);
}

export function isDifficultyUnlocked(config: SwarmConfig, unlocks: SwarmUnlocks, difficulty: number): boolean {
    return unlocked(config.difficulties[difficulty], unlocks.difficulties);
}

function firstStartingUnlocked(options: readonly Unlockable[], listName: string): number {
    const first = options.findIndex(option => startsUnlocked(option.unlock));
    if (first === NOT_FOUND) throw new Error(`SwarmConfig.${listName} has no entry whose unlock kind is Unlocked: start at least one unlocked in ${SWARM_CONFIG_FILE}`);
    return first;
}

export function firstUnlockedShip(config: SwarmConfig): number {
    return firstStartingUnlocked(config.shipModels, "shipModels");
}

export function firstUnlockedDifficulty(config: SwarmConfig): number {
    return firstStartingUnlocked(config.difficulties, "difficulties");
}

export function checkUnlockConditions(config: SwarmConfig): void {
    firstUnlockedShip(config);
    firstUnlockedDifficulty(config);
    const difficultyNames = new Set(config.difficulties.map(difficulty => difficulty.name));
    for (const option of [...config.shipModels, ...config.difficulties]) {
        const named = option.unlock.difficulty;
        if (option.unlock.kind === UnlockKind.ClearWave && named !== ANY_DIFFICULTY && !difficultyNames.has(named)) {
            throw new Error(`"${option.name}" unlocks on difficulty "${named}", which SwarmConfig.difficulties does not list: fix it in ${SWARM_CONFIG_FILE}`);
        }
    }
}

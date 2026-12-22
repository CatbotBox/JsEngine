import type {World} from "@jsengine/engine/core";
import {CONFIG_FILE} from "./configFile";
import {wrappedIndex} from "./wrappedIndex";
import {ShopConfig, ShopState} from "../generated/config";
import type {Difficulty} from "../generated/config";

export const NOT_LISTED = -1;

const NO_DIFFICULTIES = 0;

export function difficultyAt(config: ShopConfig, difficulty: number): Difficulty {
    const found = config.difficulties[difficulty];
    if (found === undefined) throw new Error(`Difficulty ${difficulty} is not in ShopConfig.difficulties (${config.difficulties.length} listed): list the difficulties in ${CONFIG_FILE}`);
    return found;
}

export function difficultyOf(world: World): Difficulty {
    return difficultyAt(world.resources.get(ShopConfig), world.resources.get(ShopState).difficulty);
}

export function difficultyNamed(config: ShopConfig, name: string): number {
    return config.difficulties.findIndex(difficulty => difficulty.name === name);
}

function olderSaveDifficultyOf(config: ShopConfig): number {
    const difficulty = difficultyNamed(config, config.olderSaveDifficulty);
    if (difficulty === NOT_LISTED) {
        const names = config.difficulties.map(each => `"${each.name}"`).join(", ");
        throw new Error(`ShopConfig.olderSaveDifficulty "${config.olderSaveDifficulty}" is not in ShopConfig.difficulties (${names}): name one of them in ${CONFIG_FILE}`);
    }
    return difficulty;
}

export function savedDifficultyOf(config: ShopConfig, name: string): number {
    const difficulty = difficultyNamed(config, name);
    return difficulty === NOT_LISTED ? olderSaveDifficultyOf(config) : difficulty;
}

export function cycledDifficulty(config: ShopConfig, difficulty: number, steps: number): number {
    const count = config.difficulties.length;
    if (count <= NO_DIFFICULTIES) throw new Error(`ShopConfig.difficulties is empty: list at least one in ${CONFIG_FILE}`);
    return wrappedIndex(difficulty + steps, count);
}

export function requireValidDifficulties(config: ShopConfig): void {
    if (config.difficulties.length === NO_DIFFICULTIES) throw new Error(`ShopConfig.difficulties is empty: list at least one in ${CONFIG_FILE}`);
    olderSaveDifficultyOf(config);
}

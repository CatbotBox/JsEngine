import type {World} from "@jsengine/engine/core";
import {wrappedIndex} from "@jsengine/engine/math";
import {CONFIG_FILE} from "./configFile";
import {ShopConfig, ShopState} from "../generated/resources";
import type {Difficulty} from "../generated/resources";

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

export function cycledDifficulty(config: ShopConfig, difficulty: number, steps: number): number {
    const count = config.difficulties.length;
    if (count <= NO_DIFFICULTIES) throw new Error(`ShopConfig.difficulties is empty: list at least one in ${CONFIG_FILE}`);
    return wrappedIndex(difficulty + steps, count);
}

export function requireValidDifficulties(config: ShopConfig): void {
    if (config.difficulties.length === NO_DIFFICULTIES) throw new Error(`ShopConfig.difficulties is empty: list at least one in ${CONFIG_FILE}`);
}

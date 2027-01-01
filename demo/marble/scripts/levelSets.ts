import {wrappedIndex} from "@jsengine/engine/math";
import type {MarbleConfig} from "../generated/resources";
import {FIRST_LEVEL_INDEX} from "./levels";

export const NO_LEVEL = -1;
const FIRST_SET = 0;
const ONE_SET = 1;

export function levelSetCount(config: MarbleConfig): number {
    return config.levelSets.length;
}

export function firstLevelOfSet(config: MarbleConfig, setIndex: number): number {
    let first = FIRST_LEVEL_INDEX;
    for (let set = FIRST_SET; set < setIndex && set < config.levelSets.length; set++) first += config.levelSets[set].levelCount;
    return first;
}

export function levelSetOf(config: MarbleConfig, levelIndex: number): number {
    let end = FIRST_LEVEL_INDEX;
    for (let set = FIRST_SET; set < config.levelSets.length; set++) {
        end += config.levelSets[set].levelCount;
        if (levelIndex < end) return set;
    }
    return Math.max(FIRST_SET, config.levelSets.length - ONE_SET);
}

export function levelInSetSlot(config: MarbleConfig, setIndex: number, slot: number): number {
    const set = config.levelSets[setIndex];
    if (set === undefined || slot >= set.levelCount) return NO_LEVEL;
    const levelIndex = firstLevelOfSet(config, setIndex) + slot;
    return levelIndex < config.levels.length ? levelIndex : NO_LEVEL;
}

export function wrappedSet(config: MarbleConfig, setIndex: number): number {
    return wrappedIndex(setIndex, Math.max(levelSetCount(config), ONE_SET));
}

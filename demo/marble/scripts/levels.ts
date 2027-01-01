import {MS_PER_SECOND} from "@jsengine/engine/math";
import type {MarbleConfig} from "../generated/resources";

export const FIRST_LEVEL_INDEX = 0;
export const LEVEL_NUMBER_OFFSET = 1;
const NEXT_LEVEL_STEP = 1;
const SECONDS_DECIMALS = 1;

export function isLastLevel(config: MarbleConfig, levelIndex: number): boolean {
    return levelIndex + NEXT_LEVEL_STEP >= config.levels.length;
}

export function levelIndexAfter(levelIndex: number): number {
    return levelIndex + NEXT_LEVEL_STEP;
}

export function levelIndexBefore(levelIndex: number): number {
    return levelIndex - NEXT_LEVEL_STEP;
}

export function levelIndexOfScene(config: MarbleConfig, scenePathOrUndefined: string | undefined, fallbackIndex: number): number {
    if (config.levels[fallbackIndex]?.scenePath === scenePathOrUndefined) return fallbackIndex;
    const found = config.levels.findIndex(level => level.scenePath === scenePathOrUndefined);
    return found < FIRST_LEVEL_INDEX ? fallbackIndex : found;
}

export function levelNumberText(config: MarbleConfig, levelIndex: number): string {
    return String(levelIndex + LEVEL_NUMBER_OFFSET).padStart(String(config.levels.length).length);
}

export function secondsText(ms: number): string {
    return (ms / MS_PER_SECOND).toFixed(SECONDS_DECIMALS);
}

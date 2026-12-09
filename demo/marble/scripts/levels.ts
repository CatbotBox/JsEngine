import type {MarbleConfig} from "../generated/config";

export const FIRST_LEVEL_INDEX = 0;
const NEXT_LEVEL_STEP = 1;

export function isLastLevel(config: MarbleConfig, levelIndex: number): boolean {
    return levelIndex + NEXT_LEVEL_STEP >= config.levels.length;
}

export function levelIndexAfter(config: MarbleConfig, levelIndex: number): number {
    return isLastLevel(config, levelIndex) ? FIRST_LEVEL_INDEX : levelIndex + NEXT_LEVEL_STEP;
}

export function levelIndexOfScene(config: MarbleConfig, scenePathOrUndefined: string | undefined, fallbackIndex: number): number {
    if (config.levels[fallbackIndex]?.scenePath === scenePathOrUndefined) return fallbackIndex;
    const found = config.levels.findIndex(level => level.scenePath === scenePathOrUndefined);
    return found < FIRST_LEVEL_INDEX ? fallbackIndex : found;
}

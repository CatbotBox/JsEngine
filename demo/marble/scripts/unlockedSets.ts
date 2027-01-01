import type {MarbleConfig} from "../generated/resources";
import {levelInSetSlot, NO_LEVEL} from "./levelSets";
import {isLevelUnlocked} from "./progress";
import type {MarbleProgressData} from "./saveDocument";

const FIRST_SLOT = 0;

export function setHasUnlockedLevel(config: MarbleConfig, progress: MarbleProgressData, setIndex: number): boolean {
    const set = config.levelSets[setIndex];
    if (set === undefined) return false;
    for (let slot = FIRST_SLOT; slot < set.levelCount; slot++) {
        const levelIndex = levelInSetSlot(config, setIndex, slot);
        if (levelIndex !== NO_LEVEL && isLevelUnlocked(config, progress, levelIndex)) return true;
    }
    return false;
}

import type {World} from "../../../src/engine/core";
import {SwarmConfig} from "../../../demo/swarm/generated/resources";
import {markTipsSeen, unlockOption, UnlockedOption} from "../../../demo/swarm/scripts/progress/progress";

export function unlockEverySwarmOption(world: World): void {
    const config = world.resources.get(SwarmConfig);
    for (const model of config.shipModels) unlockOption(world, UnlockedOption.Ship, model.name);
    for (const difficulty of config.difficulties) unlockOption(world, UnlockedOption.Difficulty, difficulty.name);
}

export function markSwarmTipsSeen(world: World): void {
    markTipsSeen(world);
}

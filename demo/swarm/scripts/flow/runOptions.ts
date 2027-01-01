import type {World} from "@jsengine/engine/core";
import {wrappedIndex} from "@jsengine/engine/math";
import {SwarmConfig, SwarmState} from "../../generated/resources";
import type {DifficultyConfig, ShipModel} from "../../generated/resources";
import {SWARM_CONFIG_FILE} from "../session";

const MIN_HIT_POINTS = 1;
const NO_OPTIONS = 0;

export function shipModelAt(config: SwarmConfig, model: number): ShipModel {
    const found = config.shipModels[model];
    if (found === undefined) throw new Error(`Ship model ${model} is not in SwarmConfig.shipModels (${config.shipModels.length} listed): list the ships in ${SWARM_CONFIG_FILE}`);
    return found;
}

export function isShipModel(config: SwarmConfig, model: number): boolean {
    return Number.isInteger(model) && model >= 0 && model < config.shipModels.length;
}

export function difficultyAt(config: SwarmConfig, difficulty: number): DifficultyConfig {
    const found = config.difficulties[difficulty];
    if (found === undefined) throw new Error(`Difficulty ${difficulty} is not in SwarmConfig.difficulties (${config.difficulties.length} listed): list the difficulties in ${SWARM_CONFIG_FILE}`);
    return found;
}

export function isDifficulty(config: SwarmConfig, difficulty: number): boolean {
    return Number.isInteger(difficulty) && difficulty >= 0 && difficulty < config.difficulties.length;
}

export function difficultyOf(world: World): DifficultyConfig {
    return difficultyAt(world.resources.get(SwarmConfig), world.resources.get(SwarmState).difficulty);
}

export function scaledHitPoints(hitPoints: number, multiplier: number): number {
    return Math.max(MIN_HIT_POINTS, Math.round(hitPoints * multiplier));
}

export function killPointsOf(world: World, points: number, comboMultiplier: number): number {
    return Math.round(points * comboMultiplier * difficultyOf(world).scoreMultiplier);
}

export function cycledOption(index: number, step: number, count: number, listName: string): number {
    if (count <= NO_OPTIONS) throw new Error(`SwarmConfig.${listName} is empty: list at least one in ${SWARM_CONFIG_FILE}`);
    return wrappedIndex(index + step, count);
}

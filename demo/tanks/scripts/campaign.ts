import type {World} from "@jsengine/engine/core";
import {TanksConfig, TanksState} from "../generated/config";
import type {ArenaConfig, BotScaling, StageConfig} from "../generated/config";
import {isSolo, TANKS_CONFIG_FILE} from "./session";

const FIRST_STAGE = 0;
const NO_BOT_TEAM_TARGET = Number.POSITIVE_INFINITY;
const UNSCALED_MULTIPLIER = 1;
const UNSCALED: BotScaling = Object.freeze({reactionMultiplier: UNSCALED_MULTIPLIER, aimHoldMultiplier: UNSCALED_MULTIPLIER, fireIntervalMultiplier: UNSCALED_MULTIPLIER});

function missingEntryReason(list: string, index: number): string {
    return `${list} has no entry ${index}: add one in ${TANKS_CONFIG_FILE}`;
}

export function arenaAt(config: TanksConfig, index: number): ArenaConfig {
    const arena = config.arenas[index];
    if (arena === undefined) throw new Error(missingEntryReason("TanksConfig.arenas", index));
    return arena;
}

export function stageAt(config: TanksConfig, index: number): StageConfig {
    const stage = config.stages[index];
    if (stage === undefined) throw new Error(missingEntryReason("TanksConfig.stages", index));
    return stage;
}

export function stageArenaOf(config: TanksConfig, index: number): ArenaConfig {
    return arenaAt(config, stageAt(config, index).arena);
}

export function freeForAllArenaOf(config: TanksConfig): ArenaConfig {
    return arenaAt(config, config.freeForAll.arena);
}

export function currentStageIndexOf(world: World): number {
    return world.resources.tryGet(TanksState)?.stage ?? FIRST_STAGE;
}

export function currentStageOf(world: World): StageConfig {
    return stageAt(world.resources.get(TanksConfig), currentStageIndexOf(world));
}

export function currentArenaOf(world: World): ArenaConfig {
    const config = world.resources.get(TanksConfig);
    return isSolo(world) ? stageArenaOf(config, currentStageIndexOf(world)) : freeForAllArenaOf(config);
}

export function playerKillsToWinOf(world: World): number {
    return isSolo(world) ? currentStageOf(world).killsToWin : world.resources.get(TanksConfig).freeForAll.killsToWin;
}

export function botTeamKillsToWinOf(world: World): number {
    return isSolo(world) ? currentStageOf(world).botKillsToWin : NO_BOT_TEAM_TARGET;
}

export function botScalingOf(world: World): BotScaling {
    return isSolo(world) ? currentStageOf(world).botScaling : UNSCALED;
}

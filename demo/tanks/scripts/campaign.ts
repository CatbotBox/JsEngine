import type {World} from "@jsengine/engine/core";
import {TanksConfig, TanksState} from "../generated/resources";
import type {ArenaConfig, BotScaling, BotSpawnPoint, DifficultyConfig, StageConfig} from "../generated/resources";
import {isVersus, playsSurvival, TANKS_CONFIG_FILE} from "./session";
import {startingDifficultyOf} from "./progress/unlocks";
import {FIRST_WAVE, survivalArenaAt, waveBotCountOf, waveBotScalingOf, waveFieldBotsOf, waveKillMultiplierOf} from "./survival/survivalWaves";
import {versusRoundOf} from "./versus/versusState";

const FIRST_STAGE = 0;
const NO_BOT_TEAM_TARGET = Number.POSITIVE_INFINITY;
const MIN_KILL_TARGET = 1;
const UNSCALED_MULTIPLIER = 1;
const ONE_PLAYER = 1;
const NO_EXTRA_PLAYERS = 0;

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

export function difficultyAt(config: TanksConfig, index: number): DifficultyConfig {
    const difficulty = config.difficulties[index];
    if (difficulty === undefined) throw new Error(missingEntryReason("TanksConfig.difficulties", index));
    return difficulty;
}

export function stageArenaOf(config: TanksConfig, index: number): ArenaConfig {
    return arenaAt(config, stageAt(config, index).arena);
}

export function waveArenaOf(config: TanksConfig, wave: number): ArenaConfig {
    return arenaAt(config, survivalArenaAt(config.survival, wave).arena);
}

export function runArenaOf(config: TanksConfig, state: Readonly<TanksState>): ArenaConfig {
    return state.survival ? waveArenaOf(config, state.wave) : stageArenaOf(config, state.stage);
}

export function versusArenaIndexAt(config: TanksConfig, round: number): number {
    const arenas = config.freeForAll.arenas;
    if (arenas.length === 0) throw new Error(`TanksConfig.freeForAll.arenas is empty: list the arenas versus rounds rotate through in ${TANKS_CONFIG_FILE}`);
    return arenas[round % arenas.length];
}

export function versusArenaOf(world: World): ArenaConfig {
    const config = world.resources.get(TanksConfig);
    return arenaAt(config, versusArenaIndexAt(config, versusRoundOf(world)));
}

export function currentStageIndexOf(world: World): number {
    return world.resources.tryGet(TanksState)?.stage ?? FIRST_STAGE;
}

export function currentWaveOf(world: World): number {
    return world.resources.tryGet(TanksState)?.wave ?? FIRST_WAVE;
}

export function noiseGroupOf(world: World): number {
    if (isVersus(world)) return versusRoundOf(world);
    return playsSurvival(world) ? currentWaveOf(world) : currentStageIndexOf(world);
}

export function currentStageOf(world: World): StageConfig {
    return stageAt(world.resources.get(TanksConfig), currentStageIndexOf(world));
}

export function currentDifficultyOf(world: World): DifficultyConfig {
    const config = world.resources.get(TanksConfig);
    return difficultyAt(config, world.resources.tryGet(TanksState)?.difficulty ?? startingDifficultyOf(config));
}

export function currentArenaIndexOf(world: World): number {
    const config = world.resources.get(TanksConfig);
    if (isVersus(world)) return versusArenaIndexAt(config, versusRoundOf(world));
    if (playsSurvival(world)) return survivalArenaAt(config.survival, currentWaveOf(world)).arena;
    return currentStageOf(world).arena;
}

export function currentArenaOf(world: World): ArenaConfig {
    return arenaAt(world.resources.get(TanksConfig), currentArenaIndexOf(world));
}

function extraPlayersOf(world: World): number {
    return Math.max(NO_EXTRA_PLAYERS, (world.resources.tryGet(TanksState)?.teamSize ?? ONE_PLAYER) - ONE_PLAYER);
}

function teamMultiplierOf(perExtraPlayer: number, extraPlayers: number): number {
    return UNSCALED_MULTIPLIER + perExtraPlayer * extraPlayers;
}

function teamScaled(target: number, perExtraPlayer: number, extraPlayers: number): number {
    return Math.max(MIN_KILL_TARGET, Math.round(target * teamMultiplierOf(perExtraPlayer, extraPlayers)));
}

export function waveBotsOf(world: World): number {
    const config = world.resources.get(TanksConfig);
    return waveBotCountOf(config.survival, currentWaveOf(world), teamMultiplierOf(config.coop.killsToWinPerExtraPlayer, extraPlayersOf(world)));
}

export function waveFieldBotsAt(world: World, botPoints: number): number {
    const config = world.resources.get(TanksConfig);
    return waveFieldBotsOf(config.survival, currentWaveOf(world), extraPlayersOf(world) * config.coop.extraBotsPerPlayer, botPoints);
}

export function killScoreMultiplierOf(world: World): number {
    const scoreMultiplier = currentDifficultyOf(world).scoreMultiplier;
    if (!playsSurvival(world)) return scoreMultiplier;
    return scoreMultiplier * waveKillMultiplierOf(world.resources.get(TanksConfig).survival, currentWaveOf(world));
}

export function playerKillsToWinOf(world: World): number {
    const config = world.resources.get(TanksConfig);
    if (isVersus(world)) return config.freeForAll.killsToWin;
    if (playsSurvival(world)) return world.resources.get(TanksState).waveBots;
    return teamScaled(currentStageOf(world).killsToWin, config.coop.killsToWinPerExtraPlayer, extraPlayersOf(world));
}

export function botTeamKillsToWinOf(world: World): number {
    if (isVersus(world) || playsSurvival(world)) return NO_BOT_TEAM_TARGET;
    const perExtraPlayer = world.resources.get(TanksConfig).coop.botKillsToWinPerExtraPlayer;
    return teamScaled(currentStageOf(world).botKillsToWin * currentDifficultyOf(world).botKillsMultiplier, perExtraPlayer, extraPlayersOf(world));
}

export function stageLineupOf(world: World): readonly BotSpawnPoint[] {
    const config = world.resources.get(TanksConfig), stage = currentStageOf(world);
    const extraBots = Math.min(stage.coopBots.length, extraPlayersOf(world) * config.coop.extraBotsPerPlayer);
    return extraBots === NO_EXTRA_PLAYERS ? stage.bots : [...stage.bots, ...stage.coopBots.slice(0, extraBots)];
}

export function botScalingOf(world: World, scaling: BotScaling): BotScaling {
    if (isVersus(world)) {
        scaling.reactionMultiplier = scaling.aimHoldMultiplier = scaling.fireIntervalMultiplier = UNSCALED_MULTIPLIER;
        return scaling;
    }
    const difficulty = currentDifficultyOf(world).botScaling;
    if (playsSurvival(world)) return waveBotScalingOf(world.resources.get(TanksConfig).survival, currentWaveOf(world), difficulty, scaling);
    const stage = currentStageOf(world).botScaling;
    scaling.reactionMultiplier = stage.reactionMultiplier * difficulty.reactionMultiplier;
    scaling.aimHoldMultiplier = stage.aimHoldMultiplier * difficulty.aimHoldMultiplier;
    scaling.fireIntervalMultiplier = stage.fireIntervalMultiplier * difficulty.fireIntervalMultiplier;
    return scaling;
}

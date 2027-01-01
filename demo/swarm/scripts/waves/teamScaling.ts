import type {World} from "@jsengine/engine/core";
import {SwarmConfig, SwarmState} from "../../generated/resources";
import type {CoopPlayerScalingConfig} from "../../generated/resources";

const SINGLE_SCALE = 1;
const ONE_PLAYER = 1;

export function extraPlayerScale(perExtraPlayer: number, players: number): number {
    return SINGLE_SCALE + perExtraPlayer * (players - ONE_PLAYER);
}

export function playerCountFrom(ships: number): number {
    return Math.max(ONE_PLAYER, ships);
}

function playerScalingOf(world: World): CoopPlayerScalingConfig {
    return world.resources.get(SwarmConfig).coop.playerScaling;
}

function wavePlayersOf(world: World): number {
    return world.resources.get(SwarmState).wavePlayers;
}

export function waveEnemyCountScaleOf(world: World): number {
    return extraPlayerScale(playerScalingOf(world).enemyCountPerExtraPlayer, wavePlayersOf(world));
}

export function waveBossHitPointsScaleOf(world: World): number {
    return extraPlayerScale(playerScalingOf(world).bossHitPointsPerExtraPlayer, wavePlayersOf(world));
}

export function waveEscortCapScaleOf(world: World): number {
    return extraPlayerScale(playerScalingOf(world).escortCapPerExtraPlayer, wavePlayersOf(world));
}

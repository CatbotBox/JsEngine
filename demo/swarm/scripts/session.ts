import type {World} from "@jsengine/engine/core";
import {NetworkClient, NetworkClientState, NetworkServer, PredictionTick} from "@jsengine/engine/network";
import {SwarmConfig, SwarmPhase, SwarmState} from "../generated/resources";

export const SWARM_CONFIG_FILE = "assets/config.asset.json";

export function isPlayPhase(phase: SwarmPhase): boolean {
    return phase === SwarmPhase.Playing || phase === SwarmPhase.Choosing;
}

export function isServerHost(world: World): boolean {
    return world.resources.tryGet(NetworkServer)?.isListening === true;
}

export function isConnectedClient(world: World): boolean {
    return world.resources.tryGet(NetworkClient)?.state === NetworkClientState.Connected;
}

export function isNetworked(world: World): boolean {
    return isServerHost(world) || isConnectedClient(world);
}

export function simulationStepMs(world: World): number {
    if (isNetworked(world)) return world.loopTiming.tickDeltaMs;
    return Math.min(world.time.deltaTimeMs, world.resources.get(SwarmConfig).maxSimulationStepMs) * world.resources.get(SwarmState).simulationTimeScale;
}

export function presentsEffects(world: World): boolean {
    return !isServerHost(world);
}

export function presentsPredictedEffects(world: World): boolean {
    if (isServerHost(world)) return false;
    return !isConnectedClient(world) || !world.resources.getOrCreate(PredictionTick).isResimulating;
}

export function snappedTo(value: number, step: number): number {
    return Math.round(value / step) * step;
}

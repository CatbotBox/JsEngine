import type {Component, World} from "@jsengine/engine/core";
import {NetworkClient, NetworkClientState, NetworkServer} from "@jsengine/engine/network";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {TanksMode, TanksState} from "../generated/resources";
import {OfflineEntity} from "./components";

export const TANKS_CONFIG_FILE = "assets/config.asset.json";

const MIN_TICKS = 1;

export function isServerHost(world: World): boolean {
    return world.resources.tryGet(NetworkServer)?.isListening === true;
}

export function isConnectedClient(world: World): boolean {
    return world.resources.tryGet(NetworkClient)?.state === NetworkClientState.Connected;
}

export function isConnectingClient(world: World): boolean {
    const state = world.resources.tryGet(NetworkClient)?.state;
    return state === NetworkClientState.Connecting || state === NetworkClientState.Handshaking;
}

export function isSolo(world: World): boolean {
    return !isServerHost(world) && !isConnectedClient(world) && !isConnectingClient(world);
}

function onlineModeOf(world: World): TanksMode | undefined {
    return isSolo(world) ? undefined : world.resources.tryGet(TanksState)?.mode;
}

export function isVersus(world: World): boolean {
    return onlineModeOf(world) === TanksMode.Versus;
}

export function isCoop(world: World): boolean {
    return onlineModeOf(world) === TanksMode.Coop;
}

export function playsCampaign(world: World): boolean {
    return isSolo(world) || isCoop(world);
}

export function playsSurvival(world: World): boolean {
    return playsCampaign(world) && world.resources.tryGet(TanksState)?.survival === true;
}

export function tickSecondsOf(world: World): number {
    return world.loopTiming.tickDeltaMs / MS_PER_SECOND;
}

export function ticksOf(world: World, ms: number): number {
    return Math.max(MIN_TICKS, Math.round(ms / world.loopTiming.tickDeltaMs));
}

export function snappedTo(value: number, step: number): number {
    return Math.round(value / step) * step;
}

export function offlineTagsOf(world: World): Component[] {
    return isServerHost(world) ? [] : [new OfflineEntity()];
}

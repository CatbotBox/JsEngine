import type {World} from "@jsengine/engine/core";
import {SceneLoader} from "@jsengine/engine/scene";
import {TanksPhase, TanksState} from "../../generated/resources";
import {versusArenaOf} from "../campaign";
import {isConnectedClient, isServerHost, isSolo, isVersus, playsCampaign} from "../session";

export const TITLE_SCENE_FILE = "scenes/title.scene.json";

export function isPlayPhase(phase: TanksPhase): boolean {
    return phase === TanksPhase.Playing || phase === TanksPhase.StageClear;
}

export function isRunOver(phase: TanksPhase): boolean {
    return phase === TanksPhase.GameOver || phase === TanksPhase.Victory;
}

export function canRetryStage(state: Readonly<TanksState>): boolean {
    return state.phase === TanksPhase.GameOver && !state.survival;
}

export function activeScenePathOf(world: World): string | undefined {
    return world.resources.tryGet(SceneLoader)?.active()?.path;
}

export function soloPhaseOf(world: World): TanksPhase | undefined {
    return isSolo(world) ? world.resources.tryGet(TanksState)?.phase : undefined;
}

export function campaignPhaseOf(world: World): TanksPhase | undefined {
    return playsCampaign(world) ? world.resources.tryGet(TanksState)?.phase : undefined;
}

export function runsArena(world: World): boolean {
    if (isServerHost(world) && isVersus(world)) return activeScenePathOf(world) === versusArenaOf(world).scene;
    return campaignPhaseOf(world) === TanksPhase.Playing;
}

export function isInPlay(world: World): boolean {
    if (isConnectedClient(world)) {
        const scene = activeScenePathOf(world);
        const teamPhase = campaignPhaseOf(world);
        return scene !== undefined && scene !== TITLE_SCENE_FILE && (teamPhase === undefined || !isRunOver(teamPhase));
    }
    const phase = soloPhaseOf(world);
    return phase !== undefined && isPlayPhase(phase);
}

export function simulationRunning(world: World): boolean {
    if (!isSolo(world)) return true;
    const state = world.resources.tryGet(TanksState);
    return state === undefined || (state.phase === TanksPhase.Playing && !state.paused);
}

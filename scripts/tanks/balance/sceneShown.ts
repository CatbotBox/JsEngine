import type {World} from "../../../src/engine/core";
import {SceneLoader} from "../../../src/engine/scene";
import {TanksConfig, TanksPhase, TanksState} from "../../../demo/tanks/generated/config";
import {TITLE_SCENE_FILE} from "../../../demo/tanks/scripts/flow/runPhases";

const MAX_LOAD_MS = 10_000;
const SETTLE_TURNS = 2;

function nextTurn(): Promise<void> {
    return new Promise(done => setImmediate(done));
}

export function stageSceneOf(world: World, stage: number): string {
    const config = world.resources.get(TanksConfig);
    return config.arenas[config.stages[stage].arena].scene;
}

export async function sceneShown(world: World, path: string): Promise<void> {
    const loader = world.resources.get(SceneLoader);
    if (loader.active()?.path === path) return;
    const started = performance.now();
    while (loader.active()?.path !== path) {
        if (performance.now() - started > MAX_LOAD_MS) throw new Error(`Tanks did not show ${path} within ${MAX_LOAD_MS} ms`);
        await nextTurn();
    }
    for (let turn = 0; turn < SETTLE_TURNS; turn++) await nextTurn();
}

export function loadingSceneOf(world: World): string | undefined {
    const state = world.resources.get(TanksState);
    if (state.phase === TanksPhase.Title) return TITLE_SCENE_FILE;
    return state.phase === TanksPhase.Starting ? stageSceneOf(world, state.stage) : undefined;
}

export async function loadingSceneShown(world: World): Promise<void> {
    const path = loadingSceneOf(world);
    if (path !== undefined) await sceneShown(world, path);
}

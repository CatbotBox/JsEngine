import type {World} from "@jsengine/engine/core";
import {TouchControls} from "@jsengine/engine/input";
import {particlesOf} from "@jsengine/engine/particles";
import {loadWorldScene} from "@jsengine/engine/scene";
import {MarbleConfig, MarbleMarathon, MarblePhase, MarbleState, TitleLanding} from "../generated/resources";
import {recordUnfinishedAttempt} from "./progress";

export const MARBLE_CONFIG_FILE = "assets/config.asset.json";

export function loadMarbleLevel(world: World, levelIndex: number): void {
    const state = world.resources.get(MarbleState), config = world.resources.get(MarbleConfig);
    const path = config.levels[levelIndex]?.scenePath;
    if (path === undefined) throw new Error(`Marble has no scene for level ${levelIndex}: list the levels under "levels" in ${MARBLE_CONFIG_FILE}`);
    recordUnfinishedAttempt(world, state);
    state.levelIndex = levelIndex;
    state.phase = MarblePhase.Loading;
    particlesOf(world).clear();
    state.paused = false;
    world.resources.tryGet(TouchControls)?.recalibrateTilt();
    loadWorldScene(world, path);
}

export function loadMarbleFrontPage(world: World): void {
    loadMarbleTitle(world);
    world.resources.get(MarbleState).titleLanding = TitleLanding.Front;
}

export function loadMarbleTitle(world: World): void {
    const state = world.resources.get(MarbleState), config = world.resources.get(MarbleConfig), marathon = world.resources.tryGet(MarbleMarathon);
    recordUnfinishedAttempt(world, state);
    state.titleLanding = marathon?.active === true ? TitleLanding.Marathon : TitleLanding.Levels;
    if (marathon !== undefined) marathon.active = false;
    state.phase = MarblePhase.Title;
    state.paused = false;
    loadWorldScene(world, config.titleScenePath);
}

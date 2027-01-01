import type {World} from "@jsengine/engine/core";
import {wrappedIndex} from "@jsengine/engine/math";
import {TanksConfig, TanksRun, TanksRunOptions} from "../../../generated/resources";
import {difficultyAt} from "../../campaign";
import {reachedStagesOn} from "../../progress/campaignProgress";
import {tanksProgressOf} from "../../progress/progress";
import {FURTHEST_STAGE, titleChoiceUnlocked, titleMenuOf} from "./titleMenu";

const FIRST_STAGE = 0;
const LAST_STAGE_OFFSET = 1;
const ONE_STAGE = 1;

export function titleReachedStages(world: World): number {
    const config = world.resources.get(TanksConfig), difficulty = difficultyAt(config, titleMenuOf(world).difficulty);
    return titleChoiceUnlocked(world) ? reachedStagesOn(tanksProgressOf(world).campaign, difficulty.name, config.stages.length) : ONE_STAGE;
}

export function choosesTitleStage(world: World): boolean {
    return world.resources.tryGet(TanksRunOptions)?.run !== TanksRun.Survival && titleReachedStages(world) > ONE_STAGE;
}

export function titleStageOf(world: World): number {
    if (!choosesTitleStage(world)) return FIRST_STAGE;
    const furthest = titleReachedStages(world) - LAST_STAGE_OFFSET, chosen = titleMenuOf(world).stage;
    return chosen === FURTHEST_STAGE ? furthest : Math.min(chosen, furthest);
}

export function stepTitleStage(world: World, step: number): void {
    if (!choosesTitleStage(world)) return;
    const count = titleReachedStages(world), next = wrappedIndex(titleStageOf(world) + step, count);
    titleMenuOf(world).stage = next === count - LAST_STAGE_OFFSET ? FURTHEST_STAGE : next;
}

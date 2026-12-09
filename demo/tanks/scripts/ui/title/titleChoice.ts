import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {TanksConfig, TanksRunOptions} from "../../../generated/config";
import {saveRunOptions, tanksProgressOf} from "../../progress/progress";
import {isDifficultyUnlocked} from "../../progress/unlocks";

const NO_CHOICE = -1;
const FIRST_DIFFICULTY = 0;

export class TanksTitleChoice extends Resource {
    public difficulty = NO_CHOICE;
}

export function titleChoiceOf(world: World): TanksTitleChoice {
    const choice = world.resources.getOrCreate(TanksTitleChoice);
    if (choice.difficulty === NO_CHOICE) choice.difficulty = world.resources.tryGet(TanksRunOptions)?.difficulty ?? FIRST_DIFFICULTY;
    return choice;
}

export function forgetTitleChoice(world: World): void {
    const choice = world.resources.tryGet(TanksTitleChoice);
    if (choice !== undefined) choice.difficulty = NO_CHOICE;
}

export function titleChoiceUnlocked(world: World): boolean {
    return isDifficultyUnlocked(world.resources.get(TanksConfig), tanksProgressOf(world).unlocks, titleChoiceOf(world).difficulty);
}

export function stepTitleDifficulty(world: World, step: number): void {
    const config = world.resources.get(TanksConfig), choice = titleChoiceOf(world), count = config.difficulties.length;
    choice.difficulty = (((choice.difficulty + step) % count) + count) % count;
    const options = world.resources.tryGet(TanksRunOptions);
    if (options === undefined || options.difficulty === choice.difficulty || !titleChoiceUnlocked(world)) return;
    options.difficulty = choice.difficulty;
    saveRunOptions(world);
}

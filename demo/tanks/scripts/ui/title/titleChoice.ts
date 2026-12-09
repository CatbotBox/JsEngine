import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {TanksRunOptions} from "../../../generated/config";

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

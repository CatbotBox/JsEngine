import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {TanksConfig, TanksRunOptions} from "../../../generated/config";
import {RecordTable, saveRunOptions, tanksProgressOf} from "../../progress/progress";
import {isDifficultyUnlocked} from "../../progress/unlocks";

const NO_CHOICE = -1;
const FIRST_DIFFICULTY = 0;

export class TanksTitleMenu extends Resource {
    public difficulty = NO_CHOICE;
    public recordsOpen = false;
    public recordTable: RecordTable = RecordTable.Solo;
}

export function titleMenuOf(world: World): TanksTitleMenu {
    const menu = world.resources.getOrCreate(TanksTitleMenu);
    if (menu.difficulty === NO_CHOICE) menu.difficulty = world.resources.tryGet(TanksRunOptions)?.difficulty ?? FIRST_DIFFICULTY;
    return menu;
}

export function forgetTitleCursor(world: World): void {
    const menu = world.resources.tryGet(TanksTitleMenu);
    if (menu !== undefined) menu.difficulty = NO_CHOICE;
}

export function titleChoiceUnlocked(world: World): boolean {
    return isDifficultyUnlocked(world.resources.get(TanksConfig), tanksProgressOf(world).unlocks, titleMenuOf(world).difficulty);
}

export function stepTitleDifficulty(world: World, step: number): void {
    const config = world.resources.get(TanksConfig), menu = titleMenuOf(world), count = config.difficulties.length;
    menu.difficulty = (((menu.difficulty + step) % count) + count) % count;
    const options = world.resources.tryGet(TanksRunOptions);
    if (options === undefined || options.difficulty === menu.difficulty || !titleChoiceUnlocked(world)) return;
    options.difficulty = menu.difficulty;
    saveRunOptions(world);
}

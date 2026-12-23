import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {wrappedIndex} from "@jsengine/engine/math";
import {TanksConfig, TanksRun, TanksRunOptions} from "../../../generated/config";
import {RecordTable, saveRunOptions, tanksProgressOf} from "../../progress/progress";
import {isDifficultyUnlocked, startingDifficultyOf} from "../../progress/unlocks";

export const FURTHEST_STAGE = -1;

const NO_CHOICE = -1;
const RUN_KINDS: readonly TanksRun[] = Object.values(TanksRun);

export class TanksTitleMenu extends Resource {
    public difficulty = NO_CHOICE;
    public stage = FURTHEST_STAGE;
    public recordsOpen = false;
    public coopOpen = false;
    public recordTable: RecordTable = RecordTable.Solo;
}

export function titleMenuOf(world: World): TanksTitleMenu {
    const menu = world.resources.getOrCreate(TanksTitleMenu);
    if (menu.difficulty === NO_CHOICE) menu.difficulty = world.resources.tryGet(TanksRunOptions)?.difficulty ?? startingDifficultyOf(world.resources.get(TanksConfig));
    return menu;
}

export function forgetTitleCursor(world: World): void {
    const menu = world.resources.tryGet(TanksTitleMenu);
    if (menu === undefined) return;
    menu.difficulty = NO_CHOICE;
    menu.stage = FURTHEST_STAGE;
}

export function titleChoiceUnlocked(world: World): boolean {
    return isDifficultyUnlocked(world.resources.get(TanksConfig), tanksProgressOf(world).unlocks, titleMenuOf(world).difficulty);
}

export function stepTitleRun(world: World, step: number): void {
    const options = world.resources.tryGet(TanksRunOptions);
    if (options === undefined) return;
    const count = RUN_KINDS.length, index = RUN_KINDS.indexOf(options.run);
    options.run = RUN_KINDS[wrappedIndex(index + step, count)];
    saveRunOptions(world);
}

export function stepTitleDifficulty(world: World, step: number): void {
    const config = world.resources.get(TanksConfig), menu = titleMenuOf(world), count = config.difficulties.length;
    menu.difficulty = wrappedIndex(menu.difficulty + step, count);
    const options = world.resources.tryGet(TanksRunOptions);
    if (options === undefined || options.difficulty === menu.difficulty || !titleChoiceUnlocked(world)) return;
    options.difficulty = menu.difficulty;
    saveRunOptions(world);
}

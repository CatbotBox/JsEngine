import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {SaveData} from "@jsengine/engine/saveData";
import {hasEarnedGoal} from "./shopGoals";
import {DECOR_DOCUMENT} from "./shopSave";
import {wrappedIndex} from "./wrappedIndex";
import {ShopConfig} from "../generated/config";
import type {DecorOption, DecorSlot} from "../generated/config";

const USUAL_OPTION = 0;

export class ShopDecorChoices extends Resource {
    public chosen: Readonly<Record<string, string>> = {};
}

function decorChoicesOf(world: World): ShopDecorChoices {
    const loaded = world.resources.tryGet(ShopDecorChoices);
    if (loaded !== undefined) return loaded;
    const choices = world.resources.insert(new ShopDecorChoices());
    choices.chosen = world.resources.getOrCreate(SaveData).load(DECOR_DOCUMENT);
    return choices;
}

export function unlockedDecorOf(world: World, slot: DecorSlot): DecorOption[] {
    return slot.options.filter(({goal}) => goal === undefined || hasEarnedGoal(world, goal));
}

export function chosenDecorOf(world: World, slot: DecorSlot): DecorOption {
    const name = decorChoicesOf(world).chosen[slot.name], unlocked = unlockedDecorOf(world, slot);
    return unlocked.find(option => option.name === name) ?? unlocked[USUAL_OPTION];
}

export function stepDecor(world: World, slot: DecorSlot, steps: number): void {
    const unlocked = unlockedDecorOf(world, slot), option = unlocked[wrappedIndex(unlocked.indexOf(chosenDecorOf(world, slot)) + steps, unlocked.length)];
    const choices = decorChoicesOf(world);
    if (choices.chosen[slot.name] === option.name) return;
    choices.chosen = {...choices.chosen, [slot.name]: option.name};
    world.resources.getOrCreate(SaveData).save(DECOR_DOCUMENT, choices.chosen);
}

export function decorUnlockedBy(config: ShopConfig, goal: string): DecorOption | undefined {
    for (const slot of config.decorSlots) {
        const option = slot.options.find(each => each.goal === goal);
        if (option !== undefined) return option;
    }
    return undefined;
}

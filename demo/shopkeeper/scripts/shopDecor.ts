import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {wrappedIndex} from "@jsengine/engine/math";
import {saveDataOf} from "@jsengine/engine/saveData";
import {hasEarnedGoal} from "./shopGoals";
import {DECOR_DOCUMENT} from "./shopSave";
import {ShopConfig} from "../generated/resources";
import type {DecorOption, DecorSlot} from "../generated/resources";

const USUAL_OPTION = 0;

export class ShopDecorChoices extends Resource {
    public chosen = new Map<string, string>();
}

function decorChoicesOf(world: World): ShopDecorChoices {
    const loaded = world.resources.tryGet(ShopDecorChoices);
    if (loaded !== undefined) return loaded;
    const choices = world.resources.insert(new ShopDecorChoices());
    choices.chosen = saveDataOf(world).load(DECOR_DOCUMENT);
    return choices;
}

export function unlockedDecorOf(world: World, slot: DecorSlot): DecorOption[] {
    return slot.options.filter(({goal}) => goal === undefined || hasEarnedGoal(world, goal));
}

export function chosenDecorOf(world: World, slot: DecorSlot): DecorOption {
    const name = decorChoicesOf(world).chosen.get(slot.name), unlocked = unlockedDecorOf(world, slot);
    return unlocked.find(option => option.name === name) ?? unlocked[USUAL_OPTION];
}

export function stepDecor(world: World, slot: DecorSlot, steps: number): void {
    const unlocked = unlockedDecorOf(world, slot), option = unlocked[wrappedIndex(unlocked.indexOf(chosenDecorOf(world, slot)) + steps, unlocked.length)];
    const {chosen} = decorChoicesOf(world);
    if (chosen.get(slot.name) === option.name) return;
    chosen.set(slot.name, option.name);
    saveDataOf(world).save(DECOR_DOCUMENT, chosen);
}

export function decorUnlockedBy(config: ShopConfig, goal: string): DecorOption | undefined {
    for (const slot of config.decorSlots) {
        const option = slot.options.find(each => each.goal === goal);
        if (option !== undefined) return option;
    }
    return undefined;
}

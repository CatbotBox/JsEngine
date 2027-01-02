import {isEmptyPlace} from "@jsengine/engine/items";
import type {ItemContainer, ItemKinds, ItemRefusal, Items, NeededItem, WornItems} from "@jsengine/engine/items";
import type {CraftRecipe, CraftingConfig} from "../../generated/resources";
import {craft, missingFor, repairWith} from "./craft";
import {isBasic} from "./tools";
import type {Belongings} from "./tools";

const LAST = 1;
const NO_USES = 0;

export interface WornOut {
    readonly container: ItemContainer | WornItems;
    readonly place: number;
    readonly kind: string;
}

export interface StationWork {
    readonly recipe: CraftRecipe;
    readonly repairs: WornOut | undefined;
}

export function mostWornOut({bag, worn}: Belongings, kinds: ItemKinds, leftAtMost: number): WornOut | undefined {
    let most: WornOut | undefined, least = leftAtMost;
    for (const container of [worn, bag]) for (let place = 0; place < container.placeCount; place++) {
        const stack = container.at(place), uses = kinds.kindOf(stack.kind)?.uses ?? NO_USES;
        if (isEmptyPlace(stack) || uses === NO_USES || isBasic(kinds, stack) || stack.usesLeft / uses >= least) continue;
        least = stack.usesLeft / uses;
        most = {container, place, kind: stack.kind};
    }
    return most;
}

export function workAt(station: string, {recipes, repair, repairsBelow}: CraftingConfig, belongings: Belongings, kinds: ItemKinds): readonly StationWork[] {
    const made = recipes.filter(recipe => recipe.station === station).map(recipe => ({recipe, repairs: undefined})), broken = repair.station === station ? mostWornOut(belongings, kinds, repairsBelow) : undefined;
    return broken === undefined ? made : [...made, {recipe: repair, repairs: broken}];
}

export function chosenOf(works: readonly StationWork[], recipe: number): StationWork | undefined {
    return works[Math.min(recipe, works.length - LAST)];
}

export function missingAt({recipe}: StationWork, {bag}: Belongings): NeededItem | undefined {
    return missingFor(recipe, bag);
}

export function finish(items: Items, {recipe, repairs}: StationWork, {bag}: Belongings): ItemRefusal | undefined {
    return repairs === undefined ? craft(items, bag, recipe) : repairWith(items, repairs.container, repairs.place, bag, recipe.needs);
}

import {isEmptyPlace} from "@jsengine/engine/items";
import type {ItemKinds, ReadonlyItemStack} from "@jsengine/engine/items";
import type {Belongings} from "../crafting/tools";

export const BAG_COLUMNS = 6;
export const WORN_COLUMNS = 3;

const ONE = 1;
const FIRST = 0;
const NOT_FOUND = -1;
const COLUMNS_FOR_EACH_WORN = BAG_COLUMNS / WORN_COLUMNS;

export interface BagChoice {
    readonly isWorn: boolean;
    readonly place: number;
}

export const ScreenStep = {
    Left: "Left",
    Right: "Right",
    Up: "Up",
    Down: "Down",
} as const;

export type ScreenStep = typeof ScreenStep[keyof typeof ScreenStep];

function within(value: number, count: number): number {
    return Math.max(FIRST, Math.min(count - ONE, value));
}

export function nextChoice({isWorn, place}: BagChoice, step: ScreenStep, bagPlaces: number): BagChoice {
    const row = Math.floor(place / BAG_COLUMNS), column = place % BAG_COLUMNS, lastRow = Math.floor((bagPlaces - ONE) / BAG_COLUMNS);
    switch (step) {
        case ScreenStep.Left:
            return {isWorn, place: isWorn ? within(place - ONE, WORN_COLUMNS) : row * BAG_COLUMNS + within(column - ONE, BAG_COLUMNS)};
        case ScreenStep.Right:
            return {isWorn, place: isWorn ? within(place + ONE, WORN_COLUMNS) : within(row * BAG_COLUMNS + within(column + ONE, BAG_COLUMNS), bagPlaces)};
        case ScreenStep.Up:
            if (isWorn) return {isWorn, place};
            return row === FIRST ? {isWorn: true, place: Math.floor(column / COLUMNS_FOR_EACH_WORN)} : {isWorn, place: place - BAG_COLUMNS};
        case ScreenStep.Down:
            if (isWorn) return {isWorn: false, place: place * COLUMNS_FOR_EACH_WORN};
            return row === lastRow ? {isWorn, place} : {isWorn, place: within(place + BAG_COLUMNS, bagPlaces)};
    }
}

export function chosenStack({bag, worn}: Belongings, {isWorn, place}: BagChoice): ReadonlyItemStack {
    return (isWorn ? worn : bag).at(place);
}

export function wornPlaceFor({worn}: Belongings, kinds: ItemKinds, stack: ReadonlyItemStack): number | undefined {
    const tags = isEmptyPlace(stack) ? [] : kinds.kindOf(stack.kind)?.tags ?? [], place = worn.named.findIndex(({accepts}) => accepts.some(tag => tags.includes(tag)));
    return place === NOT_FOUND ? undefined : place;
}

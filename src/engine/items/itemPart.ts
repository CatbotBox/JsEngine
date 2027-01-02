import type {ComponentCtor} from "../core/component";
import {savedChoice, savedOptional} from "../saveData/savedShapes";
import {ItemContainer, WornItems} from "./itemContainer";

export const ItemPart = {
    Bag: "bag",
    Worn: "worn",
} as const;

export type ItemPart = typeof ItemPart[keyof typeof ItemPart];

export const ITEM_PART_SHAPE = savedOptional(savedChoice<ItemPart>([ItemPart.Bag, ItemPart.Worn]));

export function componentOfPart(part: ItemPart): ComponentCtor<ItemContainer> {
    return part === ItemPart.Worn ? WornItems : ItemContainer;
}

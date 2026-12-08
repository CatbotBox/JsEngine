import type {World} from "@jsengine/engine/core";
import {SaveData} from "@jsengine/engine/saveData";
import type {SaveDocument} from "@jsengine/engine/saveData";
import {ShopState} from "../generated/config";

export interface SavedShop {
    readonly day: number;
    readonly gold: number;
    readonly stock: readonly number[];
}

const FIRST_VERSION = 1;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function savedShopOf(data: unknown, storedVersion: number): SavedShop | undefined {
    if (storedVersion !== FIRST_VERSION || !isRecord(data)) return undefined;
    const {day, gold, stock} = data;
    if (!isCount(day) || !isCount(gold) || !Array.isArray(stock) || !stock.every(isCount)) return undefined;
    return {day, gold, stock};
}

export const SHOP_DOCUMENT: SaveDocument<SavedShop | undefined> = {
    key: "shop",
    version: FIRST_VERSION,
    fallback: () => undefined,
    read: savedShopOf,
};

export function restoreSavedShop(world: World): void {
    const saved = world.resources.getOrCreate(SaveData).load(SHOP_DOCUMENT);
    if (saved === undefined) return;
    const state = world.resources.get(ShopState);
    state.day = saved.day;
    state.gold = saved.gold;
    state.stock = state.stock.map((count, item) => saved.stock[item] ?? count);
}

export function saveShop(world: World): void {
    const state = world.resources.get(ShopState);
    world.resources.getOrCreate(SaveData).save(SHOP_DOCUMENT, {day: state.day, gold: state.gold, stock: [...state.stock]});
}

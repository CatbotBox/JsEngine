import type {World} from "@jsengine/engine/core";
import {ShopConfig, ShopPhase, ShopState} from "../generated/config";
import {saveShop} from "./shopSave";

export function itemName(world: World, item: number): string {
    return world.resources.get(ShopConfig).items[item]?.name ?? "";
}

export function sellItem(world: World, item: number, priceGold: number): void {
    const state = world.resources.get(ShopState);
    state.stock = state.stock.map((count, index) => index === item ? count - 1 : count);
    state.gold += priceGold;
    state.salesToday++;
    state.earnedToday += priceGold;
    state.message = `Sold ${itemName(world, item)} for ${priceGold}g.`;
    saveShop(world);
}

export function buyStock(world: World, item: number): void {
    const config = world.resources.get(ShopConfig), state = world.resources.get(ShopState);
    const shopItem = config.items[item];
    if (shopItem === undefined) return;
    if (state.gold < shopItem.cost) {
        state.message = `Not enough gold for ${shopItem.name} (${shopItem.cost}g).`;
        return;
    }
    state.gold -= shopItem.cost;
    state.stock = state.stock.map((count, index) => index === item ? count + 1 : count);
    state.message = `Bought 1 ${shopItem.name} for ${shopItem.cost}g.`;
    saveShop(world);
}

export function openNextDay(world: World): void {
    const state = world.resources.get(ShopState);
    state.day++;
    state.customersServed = 0;
    state.salesToday = 0;
    state.earnedToday = 0;
    state.phase = ShopPhase.Waiting;
    state.message = `Day ${state.day}: the shop is open.`;
    saveShop(world);
}

export function daySummaryText(world: World): string {
    const state = world.resources.get(ShopState);
    return `Day ${state.day} is over.\nSales: ${state.salesToday}\nEarned: ${state.earnedToday}g\nGold: ${state.gold}g`;
}

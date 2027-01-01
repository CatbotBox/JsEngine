import type {World} from "@jsengine/engine/core";
import {stockChangedBy} from "./goods";
import {closeDay, record} from "./shopRules";
import {saveShop} from "./shopSave";
import {auctionResultOf, clearLot, fairResultLineOf, largestLotsOf, sendsToFair} from "./townFair";
import {FairLot, ShopConfig, ShopPeople, ShopPhase, ShopState} from "../generated/resources";

const LEAST_UNITS = 1;
const LEAST_GOLD = 1;
const RETURNED = 1;

export const LotOutcome = {
    Set: "set",
    Impossible: "impossible",
} as const;

export type LotOutcome = typeof LotOutcome[keyof typeof LotOutcome];

export function setFairLot(world: World, item: number, count: number, lowestGold: number): LotOutcome {
    const state = world.resources.get(ShopState), largest = largestLotsOf(world.resources.get(ShopConfig), world.resources.get(ShopPeople), state).find(lot => lot.item === item);
    if (largest === undefined || count < LEAST_UNITS || count > largest.count || lowestGold < LEAST_GOLD || !Number.isInteger(count) || !Number.isInteger(lowestGold)) return LotOutcome.Impossible;
    state.fair = {...state.fair, lot: Object.assign(new FairLot(), {item, count, lowestGold})};
    saveShop(world);
    return LotOutcome.Set;
}

export function sendNothing(world: World): void {
    const state = world.resources.get(ShopState);
    if (!sendsToFair(world.resources.get(ShopPeople), state)) return;
    clearLot(state);
    saveShop(world);
}

export function settleAuction(world: World): void {
    const state = world.resources.get(ShopState), {lot} = state.fair;
    if (state.phase !== ShopPhase.Auction || lot === undefined) return;
    const {sold, gold} = auctionResultOf(lot);
    if (sold) {
        state.gold += gold;
        state.earnedToday += gold;
    } else state.stock = stockChangedBy(state.stock, [lot], RETURNED);
    record(world, fairResultLineOf(world.resources.get(ShopConfig), world.resources.get(ShopPeople), lot));
    closeDay(world);
}

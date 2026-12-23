import type {AudioClip} from "@jsengine/engine/audio";
import type {World} from "@jsengine/engine/core";
import {CustomerMood} from "./components";
import type {Customer} from "./components";
import {saveShop} from "./shopSave";
import {playShopSound} from "./shopSounds";
import {ShopConfig, ShopState} from "../generated/config";
import type {Visit} from "../generated/config";

const NO_TIME = 0;

export const DealOutcome = {
    Agreed: "agreed",
    Continued: "continued",
    WalkedOut: "walkedOut",
    Impossible: "impossible",
} as const;

export type DealOutcome = typeof DealOutcome[keyof typeof DealOutcome];

export function react(customer: Customer, mood: CustomerMood): void {
    customer.mood = mood;
    customer.moodMs = NO_TIME;
}

export function finishDeal(world: World): void {
    const state = world.resources.get(ShopState);
    state.counterGoods = [];
    state.customerAnswered = true;
    saveShop(world);
}

export function continueDeal(world: World, customer: Customer, visit: Visit, words: string, mood: CustomerMood, clip: AudioClip | undefined = world.resources.get(ShopConfig).sounds.haggle): DealOutcome {
    visit.reply = words;
    react(customer, mood);
    playShopSound(world, clip);
    saveShop(world);
    return DealOutcome.Continued;
}

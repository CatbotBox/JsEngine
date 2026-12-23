import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {SaveData} from "@jsengine/engine/saveData";
import {COACHING_DOCUMENT} from "./shopSave";
import type {CoachLines} from "../generated/config";

export const CoachTip = {
    Offer: "offer",
    Ask: "ask",
    Reply: "reply",
    Rush: "rush",
    Rent: "rent",
    Evening: "evening",
    Market: "market",
    Rumour: "rumour",
    Manner: "manner",
    Wince: "wince",
    Mixed: "mixed",
    Regular: "regular",
    Lot: "lot",
    Seller: "seller",
    Advice: "advice",
    Order: "order",
    Collect: "collect",
} as const satisfies Readonly<Record<string, keyof CoachLines>>;

export type CoachTip = typeof CoachTip[keyof typeof CoachTip];

export const EVERY_COACH_TIP: readonly CoachTip[] = Object.values(CoachTip);

export class ShopCoaching extends Resource {
    public begun = false;
    public on = false;
    public readonly seen = new Set<string>();
}

export function shopCoachingOf(world: World): ShopCoaching {
    const loaded = world.resources.tryGet(ShopCoaching);
    if (loaded !== undefined) return loaded;
    const coaching = world.resources.insert(new ShopCoaching()), saved = world.resources.getOrCreate(SaveData).load(COACHING_DOCUMENT);
    if (saved === undefined) return coaching;
    coaching.begun = true;
    coaching.on = saved.on;
    for (const tip of saved.seen) coaching.seen.add(tip);
    return coaching;
}

function saveCoaching(world: World, coaching: ShopCoaching): void {
    coaching.begun = true;
    world.resources.getOrCreate(SaveData).save(COACHING_DOCUMENT, {on: coaching.on, seen: [...coaching.seen]});
}

export function beginCoachingFirstShop(world: World): void {
    const coaching = shopCoachingOf(world);
    if (coaching.begun) return;
    coaching.on = true;
    saveCoaching(world, coaching);
}

function everyTipSeen(coaching: ShopCoaching): boolean {
    return EVERY_COACH_TIP.every(tip => coaching.seen.has(tip));
}

export function markCoachTipSeen(world: World, tip: CoachTip): void {
    const coaching = shopCoachingOf(world);
    if (coaching.seen.has(tip)) return;
    coaching.seen.add(tip);
    saveCoaching(world, coaching);
}

export function toggleCoaching(world: World): void {
    const coaching = shopCoachingOf(world);
    coaching.on = !coaching.on;
    if (coaching.on && everyTipSeen(coaching)) coaching.seen.clear();
    saveCoaching(world, coaching);
}

import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {saveDataOf} from "@jsengine/engine/saveData";
import {COACHING_DOCUMENT} from "./shopSave";
import type {CoachLines} from "../generated/resources";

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
    public seen = new Set<string>();
}

export function shopCoachingOf(world: World): ShopCoaching {
    const loaded = world.resources.tryGet(ShopCoaching);
    if (loaded !== undefined) return loaded;
    const coaching = world.resources.insert(new ShopCoaching());
    coaching.seen = saveDataOf(world).load(COACHING_DOCUMENT).seen;
    return coaching;
}

export function markCoachTipSeen(world: World, tip: CoachTip): void {
    const coaching = shopCoachingOf(world);
    if (coaching.seen.has(tip)) return;
    coaching.seen.add(tip);
    saveDataOf(world).save(COACHING_DOCUMENT, coaching);
}

export function startTipsOverOnceAllSeen(world: World): void {
    const coaching = shopCoachingOf(world);
    if (!EVERY_COACH_TIP.every(tip => coaching.seen.has(tip))) return;
    coaching.seen.clear();
    saveDataOf(world).save(COACHING_DOCUMENT, coaching);
}

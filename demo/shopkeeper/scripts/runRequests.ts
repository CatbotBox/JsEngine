import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";

export const ShopOpening = {
    None: "none",
    NewShop: "newShop",
    Continue: "continue",
} as const;

export type ShopOpening = typeof ShopOpening[keyof typeof ShopOpening];

export class ShopRunRequests extends Resource {
    public opening: ShopOpening = ShopOpening.None;
    public returnToTitle = false;
    public howToPlayOpen = false;
}

export function shopRunRequestsOf(world: World): ShopRunRequests {
    return world.resources.getOrCreate(ShopRunRequests);
}

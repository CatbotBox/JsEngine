import {NULL_ENTITY, Resource} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";

export const ShopOpening = {
    None: "none",
    NewShop: "newShop",
    Continue: "continue",
} as const;

export type ShopOpening = typeof ShopOpening[keyof typeof ShopOpening];

export const ShopPage = {
    None: "none",
    HowToPlay: "howToPlay",
    Settings: "settings",
    Goals: "goals",
    Decorate: "decorate",
} as const;

export type ShopPage = typeof ShopPage[keyof typeof ShopPage];

export class ShopRunRequests extends Resource {
    public opening: ShopOpening = ShopOpening.None;
    public returnToTitle = false;
    public page: ShopPage = ShopPage.None;
    public focusedBeforePage: Entity = NULL_ENTITY;
}

export function shopRunRequestsOf(world: World): ShopRunRequests {
    return world.resources.getOrCreate(ShopRunRequests);
}

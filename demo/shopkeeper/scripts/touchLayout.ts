import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";

export class ShopTouchLayout extends Resource {
    public touched = false;
}

export function shopTouchLayoutOf(world: World): ShopTouchLayout {
    return world.resources.getOrCreate(ShopTouchLayout);
}

import {Resource} from "../core/resource";
import type {World} from "../core/world";

export class OnlinePlayer extends Resource {
    public nameOrNone: string | undefined;
}

export function onlinePlayerNameOf(world: World): string | undefined {
    return world.resources.tryGet(OnlinePlayer)?.nameOrNone;
}

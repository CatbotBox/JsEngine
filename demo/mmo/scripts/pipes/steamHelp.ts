import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";

export class SteamHelp extends Resource {
    public readonly kinds = new Set<string>();
}

export function steamHelps(world: World, kind: string): boolean {
    return world.resources.tryGet(SteamHelp)?.kinds.has(kind) === true;
}

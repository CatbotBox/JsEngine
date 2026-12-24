import type {World} from "../../core/world";
import {SpriteCrowd} from "./spriteCrowd";
import type {CrowdSource} from "./spriteCrowd";

const sourcesOf = new WeakMap<SpriteCrowd, Set<CrowdSource>>();

function newCrowd(world: World): SpriteCrowd {
    const sources = new Set<CrowdSource>(), crowd = Object.assign(new SpriteCrowd(), {paintInto: ((painter, view) => {
        for (const source of sources) source.paintInto(painter, view);
    }) satisfies CrowdSource["paintInto"]});
    sourcesOf.set(crowd, sources);
    return world.resources.insert(crowd);
}

export function joinSpriteCrowd(world: World, source: CrowdSource): void {
    sourcesOf.get(world.resources.tryGet(SpriteCrowd) ?? newCrowd(world))!.add(source);
}

export function leaveSpriteCrowd(world: World, source: CrowdSource): void {
    const crowd = world.resources.tryGet(SpriteCrowd), sources = crowd === undefined ? undefined : sourcesOf.get(crowd);
    if (sources?.delete(source) === true && sources.size === 0) world.resources.remove(SpriteCrowd);
}

import type {World} from "@jsengine/engine/core";
import {Random} from "@jsengine/engine/math";
import {Demo2dConfig} from "../generated/config";

export function randomOf(world: World): Random {
    const random = world.resources.getOrCreate(Random);
    random.reseedIfChanged(world.resources.get(Demo2dConfig).randomSeed);
    return random;
}

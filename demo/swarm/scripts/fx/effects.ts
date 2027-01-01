import type {World} from "@jsengine/engine/core";
import {particlesOf} from "@jsengine/engine/particles";
import {SwarmConfig} from "../../generated/resources";
import type {ShockwaveVariant} from "../../generated/resources";
import {SWARM_CONFIG_FILE} from "../session";

const SHOCKWAVES_FIELD = "SwarmConfig.bomb.shockwaves";

export function shockwaveFor(variants: readonly ShockwaveVariant[], radiusUnits: number): ShockwaveVariant {
    if (variants.length === 0) throw new Error(`${SHOCKWAVES_FIELD} is empty: list at least one shockwave effect with its radius in ${SWARM_CONFIG_FILE}`);
    let closest = variants[0];
    for (const variant of variants) {
        if (Math.abs(variant.radiusUnits - radiusUnits) < Math.abs(closest.radiusUnits - radiusUnits)) closest = variant;
    }
    return closest;
}

export function presentShockwave(world: World, x: number, y: number, radiusUnits: number): void {
    particlesOf(world).burst(shockwaveFor(world.resources.get(SwarmConfig).bomb.shockwaves, radiusUnits).effect, x, y);
}

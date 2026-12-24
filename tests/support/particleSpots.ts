import type {World} from "../../src/engine/core";
import {particlesOf} from "../../src/engine/particles";
import type {ParticleEffect} from "../../src/engine/particles";
import {DrawnParticle} from "../../src/engine/particles/particleCrowd";
import type {ParticleSpot} from "../../src/engine/particles";

const FIRST_LAYER = 0;

export function particleSpots(world: World, effect: ParticleEffect | undefined, layerIndex: number = FIRST_LAYER): ParticleSpot[] {
    const particles = particlesOf(world), drawn = new DrawnParticle(), spots: ParticleSpot[] = [];
    for (const shown of particles.shown) {
        const crowd = shown.crowds[layerIndex], layer = shown.effect.layers[layerIndex], origin = shown.originIn(world);
        if (shown.effect !== effect || crowd === undefined) continue;
        for (let index = 0; index < crowd.count; index++) {
            if (crowd.drawnInto(drawn, layer, index, particles.stepsBack, particles.stepSeconds)) spots.push({x: origin.x + drawn.x, y: origin.y + drawn.y, z: origin.z + drawn.z});
        }
    }
    return spots;
}

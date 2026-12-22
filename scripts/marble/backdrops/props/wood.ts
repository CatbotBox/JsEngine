import {Color} from "../color";
import {fractalNoise, noise, smoothstep} from "../noise";
import {Finish, Material, SATIN} from "../surface";

const GRAIN_ALONG = 0.09;
const GRAIN_ACROSS = 0.9;
const RINGS_PER_UNIT = 3.1;
const FIBRE_ALONG = 0.5;
const FIBRE_ACROSS = 11;
const FIBRE_SHADE = 0.3;
const TONE_SHADE = 0.45;
const WARP_OCTAVES = 3;
const RING_DRIFT = 0.35;
const RING_EDGE = 0.45;
const RING_DARKNESS = 0.75;
const SEED_STRIDE = 13.7;

export interface WoodTones {
    readonly light: Color;
    readonly dark: Color;
}

export function wood(tones: WoodTones, seed: number, finish: Finish = SATIN): Material {
    const shift = seed * SEED_STRIDE;
    const tone = 1 - TONE_SHADE * noise(shift, shift, shift);
    return surface => {
        const along = surface.x + shift, across = surface.z + shift, depth = surface.y + shift;
        const warp = fractalNoise(along * GRAIN_ALONG, depth * GRAIN_ACROSS, across * GRAIN_ACROSS, WARP_OCTAVES);
        const ring = Math.abs(((warp * RINGS_PER_UNIT + across * RING_DRIFT) % 1 + 1) % 1 - 0.5) * 2;
        const fibre = noise(along * FIBRE_ALONG, depth * FIBRE_ACROSS, across * FIBRE_ACROSS);
        surface.setColor(tones.light);
        surface.blend(tones.dark, smoothstep(RING_EDGE, 1, ring) * RING_DARKNESS);
        surface.shade(tone * (1 - FIBRE_SHADE * fibre));
        surface.setFinish(finish);
    };
}

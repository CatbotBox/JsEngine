import {Color} from "../color";
import {noise, smoothstep} from "../noise";
import {length2} from "../shapes";
import {GLASSY, LACQUER, Material, SATIN} from "../surface";
const BAND_EDGE = {from: 0.45, to: 0.55};
const SWIRL = {arms: 2, climb: 4, wobble: 3, wobbleFrequency: 2, from: 0.2, to: 0.7};
const GLASS_GLOW = 0.05;
const STRIPE = {from: 0.55, to: 0.7, lip: 0.92};

export function banded(first: Color, second: Color, bandUnits: number): Material {
    return surface => {
        surface.setColor(first);
        surface.blend(second, smoothstep(BAND_EDGE.from, BAND_EDGE.to, Math.abs((length2(surface.x, surface.z) / bandUnits) % 2 - 1)));
        surface.setFinish(LACQUER);
    };
}

export function swirledGlass(base: Color, swirl: Color): Material {
    return surface => {
        const twist = Math.sin(Math.atan2(surface.z, surface.x) * SWIRL.arms + surface.y * SWIRL.climb + SWIRL.wobble * noise(surface.x * SWIRL.wobbleFrequency, surface.y * SWIRL.wobbleFrequency, surface.z * SWIRL.wobbleFrequency));
        surface.setColor(base);
        surface.blend(swirl, smoothstep(SWIRL.from, SWIRL.to, twist));
        surface.setGlow([surface.red, surface.green, surface.blue], GLASS_GLOW);
        surface.setFinish(GLASSY);
    };
}

export function enamel(color: Color, trim: Color, halfHeight: number): Material {
    return surface => {
        surface.setColor(Math.abs(surface.y) > halfHeight * STRIPE.from && Math.abs(surface.y) < halfHeight * STRIPE.to || surface.y > halfHeight * STRIPE.lip ? trim : color);
        surface.setFinish(SATIN);
    };
}

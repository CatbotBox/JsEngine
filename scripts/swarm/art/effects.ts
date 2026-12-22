import {cloudNoise} from "./noise";
import {falloff, mixedRgb, NOTHING, over, rampRgb} from "./softPainter";
import type {Glow, RampStop} from "./softPainter";
import type {GlowArt} from "./shots";

const FULL_TURN = Math.PI * 2;
const LONE_FRAME = 1;
const NO_WRAP = 4096;
const FIRE: readonly RampStop[] = [{at: 0, rgb: 0x3a1830}, {at: 0.25, rgb: 0x8c2430}, {at: 0.5, rgb: 0xf06020}, {at: 0.72, rgb: 0xffc040}, {at: 1, rgb: 0xfffbe0}];
const WAVE: readonly RampStop[] = [{at: 0, rgb: 0xf05818}, {at: 0.5, rgb: 0xffb440}, {at: 1, rgb: 0xfff6d0}];
const FIRE_STEPS = 6;

function easedOut(cycle: number): number {
    return 1 - (1 - cycle) ** 2.6;
}

function lumps(x: number, y: number, scale: number, seed: number): number {
    return cloudNoise(x * scale + 64, y * scale + 64, NO_WRAP, NO_WRAP, 3, seed) - 0.5;
}

function burst(name: string, sizeUnits: number, frames: number, seed: number): GlowArt {
    const reach = sizeUnits * 0.36;
    return {
        name, widthUnits: sizeUnits, heightUnits: sizeUnits, headings: 1, frames,
        glowAt: cycle => {
            const radius = reach * (0.3 + 0.7 * easedOut(cycle)), hollow = cycle < 0.4 ? Number.NEGATIVE_INFINITY : reach * (cycle - 0.4) * 1.4, heat = 1.15 - cycle * 0.95;
            return (x, y) => {
                const distance = Math.hypot(x, y) + lumps(x, y, 2.6 / reach, seed) * reach * 0.7 * (0.35 + cycle);
                const glow: Glow = {rgb: 0xff8030, alpha: falloff(Math.max(0, distance - radius), reach * 0.35) * 0.45 * (1 - cycle)};
                if (distance > radius || distance < hollow) return distance < hollow ? NOTHING : glow;
                const temperature = Math.round((heat - distance / radius * 0.45 + lumps(x, y, 5 / reach, seed + 7) * 0.5) * FIRE_STEPS) / FIRE_STEPS;
                return over({rgb: rampRgb(FIRE, temperature), alpha: 1 - cycle * 0.55}, glow);
            };
        },
    };
}

function shockwave(name: string, radiusUnits: number, pixelsPerUnit: number): GlowArt {
    return {
        name, widthUnits: radiusUnits * 2 + 4, heightUnits: radiusUnits * 2 + 4, headings: 1, frames: 7, pixelsPerUnit,
        glowAt: cycle => {
            const radius = radiusUnits * (0.18 + 0.82 * easedOut(cycle + 1 / 7)), thickness = 0.5 + 3 * (1 - cycle), strength = 1 - cycle * 0.75;
            return (x, y) => {
                const distance = Math.hypot(x, y), offset = distance - radius + lumps(x, y, 0.45, 31) * 1.6;
                const inside: Glow = {rgb: 0xffa040, alpha: distance < radius ? 0.2 * strength * (distance / radius) ** 3 : 0};
                if (Math.abs(offset) < thickness * 0.5) return {rgb: rampRgb(WAVE, 1 - Math.abs(offset) / thickness - cycle * 0.8), alpha: 1 - cycle * 0.45};
                return over({rgb: 0xff8030, alpha: falloff(Math.abs(offset) - thickness * 0.5, 2.6) * 0.5 * strength}, inside);
            };
        },
    };
}

function flare(name: string, sizeUnits: number, frames: number, coreRgb: number, haloRgb: number): GlowArt {
    return {
        name, widthUnits: sizeUnits, heightUnits: sizeUnits, headings: 1, frames,
        glowAt: cycle => {
            const reach = sizeUnits * 0.5 * (1 - cycle * 0.65), strength = 1 - cycle * 0.7;
            return (x, y) => {
                const distance = Math.hypot(x, y);
                return over({rgb: coreRgb, alpha: distance < reach * 0.42 ? strength : 0}, {rgb: haloRgb, alpha: falloff(distance, reach) * 0.85 * strength});
            };
        },
    };
}

function expandingRing(name: string, sizeUnits: number, frames: number, rgb: number, segments: number): GlowArt {
    return {
        name, widthUnits: sizeUnits, heightUnits: sizeUnits, headings: 1, frames,
        glowAt: cycle => {
            const radius = sizeUnits * 0.4 * easedOut(cycle + 1 / frames), strength = 1 - cycle * 0.8;
            return (x, y) => {
                const distance = Math.hypot(x, y), onSegment = Math.cos(Math.atan2(y, x) * segments + cycle * 2.4) > -0.35;
                const offset = Math.abs(distance - radius), trailing = Math.abs(distance - radius * 0.72);
                if (onSegment && offset < 0.32 * (1.4 - cycle)) return {rgb: mixedRgb(rgb, 0xffffff, 0.5 - cycle), alpha: strength};
                if (!onSegment && trailing < 0.16) return {rgb, alpha: strength * 0.8};
                return {rgb, alpha: falloff(offset, 1.5) * 0.4 * strength};
            };
        },
    };
}

const SHARD: GlowArt = {
    name: "shard", widthUnits: 1.5, heightUnits: 1.5, headings: 1, frames: 4,
    glowAt: cycle => {
        const cos = Math.cos(cycle * FULL_TURN / 4), sin = Math.sin(cycle * FULL_TURN / 4);
        return (x, y) => {
            const along = Math.abs(x * cos + y * sin), across = Math.abs(y * cos - x * sin);
            return along < 0.6 && across < 0.3 ? {rgb: y < 0 ? 0xffffff : 0xb0b0b0, alpha: 1} : NOTHING;
        };
    },
};

export const EFFECTS: readonly GlowArt[] = [
    burst("explosion", 9, 8, 3),
    burst("bigExplosion", 16, 8, 11),
    flare("thrust", 3.5, 6, 0xffffff, 0xb0b8c8),
    flare("spark", 1.75, LONE_FRAME, 0xffffff, 0xffffff),
    flare("muzzle", 3.5, 3, 0xffffff, 0xffc040),
    expandingRing("shipHit", 13, 6, 0xff5060, 6),
    expandingRing("augmentPicked", 15, 7, 0xc890ff, 5),
    expandingRing("magazineFull", 9, 5, 0x60ffd0, 4),
    SHARD,
];

export const SHOCKWAVES: readonly GlowArt[] = [shockwave("shockwave", 18, 4), shockwave("shockwave25", 25, 2), shockwave("shockwave35", 35, 2), shockwave("shockwave49", 49, 2)];

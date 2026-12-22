import {cloudNoise, hashed} from "./noise";
import {falloff, mixedRgb, NOTHING, rampRgb} from "./softPainter";
import type {Glow, RampStop} from "./softPainter";
import type {GlowArt} from "./shots";

const NEBULA_WIDTH_UNITS = 160;
const NEBULA_HEIGHT_UNITS = 96;
const CLOUD_UNITS = 32;
const CLOUD_COLUMNS = NEBULA_WIDTH_UNITS / CLOUD_UNITS;
const CLOUD_ROWS = NEBULA_HEIGHT_UNITS / CLOUD_UNITS;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const BAYER_SIDE = 4;
const NEBULA_STEPS = 7;
const NO_WRAP = 4096;

function dithered(value: number, column: number, row: number, steps: number): number {
    const threshold = (BAYER[(row & BAYER_SIDE - 1) * BAYER_SIDE + (column & BAYER_SIDE - 1)] + 0.5) / BAYER.length;
    return Math.min(1, Math.max(0, Math.floor(value * steps + threshold) / steps));
}

function nebula(name: string, seed: number, stops: readonly RampStop[], pixelsPerUnit: number): GlowArt {
    return {
        name, widthUnits: NEBULA_WIDTH_UNITS, heightUnits: NEBULA_HEIGHT_UNITS, headings: 1, frames: 1, pixelsPerUnit,
        glowAt: () => (x, y) => {
            const u = x / CLOUD_UNITS + CLOUD_COLUMNS, v = y / CLOUD_UNITS + CLOUD_ROWS;
            const bend = cloudNoise(u, v, CLOUD_COLUMNS, CLOUD_ROWS, 3, seed + 20) * 1.6;
            const cloud = cloudNoise(u + bend, v + bend * 0.6, CLOUD_COLUMNS, CLOUD_ROWS, 5, seed), dust = cloudNoise(u - bend, v, CLOUD_COLUMNS, CLOUD_ROWS, 4, seed + 40);
            const density = Math.max(0, (cloud - 0.42) * 2.9) * (0.45 + Math.min(1, Math.max(0, (dust - 0.35) * 3)));
            const level = dithered(Math.min(1, density), Math.floor(x * pixelsPerUnit), Math.floor(y * pixelsPerUnit), NEBULA_STEPS);
            return {rgb: rampRgb(stops, level), alpha: 1};
        },
    };
}

export interface PlanetColors {
    readonly dark: number;
    readonly middle: number;
    readonly light: number;
    readonly rim: number;
}

function planet(name: string, radiusUnits: number, seed: number, stretch: number, colors: PlanetColors, ringed: boolean): GlowArt {
    const sizeUnits = radiusUnits * (ringed ? 4 : 2.6);
    return {
        name, widthUnits: sizeUnits, heightUnits: ringed ? radiusUnits * 2.6 : sizeUnits, headings: 1, frames: 1,
        glowAt: () => (x, y) => {
            const distance = Math.hypot(x, y) / radiusUnits, ringY = (y - x * 0.22) * 3.6, ringDistance = Math.hypot(x, ringY) / radiusUnits;
            const inRing = ringed && ringDistance > 1.32 && ringDistance < 1.85 && Math.abs(ringDistance - 1.6) > 0.03, inFront = ringY > 0 || distance > 1;
            const column = Math.floor(x * 4), row = Math.floor(y * 4);
            if (inRing && inFront) return {rgb: mixedRgb(colors.middle, colors.light, dithered(0.5 - Math.abs(ringDistance - 1.5) + x / radiusUnits * -0.2, column, row, 4)), alpha: 1};
            if (distance > 1) return {rgb: colors.rim, alpha: falloff(distance - 1, 0.26) * 0.28 * Math.max(0, 0.45 - (x + y) / radiusUnits * 0.5)};
            const depth = Math.sqrt(1 - distance * distance), lit = Math.max(0, (-x * 0.55 - y * 0.6) / radiusUnits + depth * 0.5);
            const surface = cloudNoise(x / radiusUnits * 2.4 / (0.4 + depth) + 32, y / radiusUnits * 2.4 * stretch + 32, NO_WRAP, NO_WRAP, 4, seed);
            const level = dithered(lit * (0.6 + surface * 0.8), column, row, 6);
            return {rgb: rampRgb([{at: 0, rgb: colors.dark}, {at: 0.5, rgb: colors.middle}, {at: 1, rgb: colors.light}], level), alpha: 1};
        },
    };
}

function asteroid(name: string, sizeUnits: number, seed: number): GlowArt {
    return {
        name, widthUnits: sizeUnits, heightUnits: sizeUnits, headings: 1, frames: 1,
        glowAt: () => (x, y) => {
            const radius = sizeUnits * 0.4, bump = cloudNoise(x / radius * 1.6 + 32, y / radius * 1.6 + 32, NO_WRAP, NO_WRAP, 3, seed), distance = Math.hypot(x, y * 1.2) / radius + (bump - 0.5) * 0.9;
            if (distance > 1) return NOTHING;
            const lit = 0.45 - (x + y) / radius * 0.32 + (hashed(Math.floor(x * 2), Math.floor(y * 2), seed) - 0.5) * 0.18;
            return {rgb: mixedRgb(0x0e1220, 0x4c5674, Math.round(Math.min(1, Math.max(0, lit)) * 5) / 5), alpha: 1};
        },
    };
}

function star(name: string, reachUnits: number): GlowArt {
    return {
        name, widthUnits: reachUnits * 2, heightUnits: reachUnits * 2, headings: 1, frames: 1,
        glowAt: () => (x, y): Glow => {
            const near = Math.max(Math.abs(x), Math.abs(y)), off = Math.min(Math.abs(x), Math.abs(y));
            return {rgb: 0xffffff, alpha: near < 0.25 ? 1 : off < 0.25 ? falloff(near, reachUnits) : 0};
        },
    };
}

const DEEP: readonly RampStop[] = [{at: 0, rgb: 0x070a16}, {at: 0.3, rgb: 0x0f1430}, {at: 0.65, rgb: 0x221a48}, {at: 1, rgb: 0x40265c}];
const TEAL: readonly RampStop[] = [{at: 0, rgb: 0x050c14}, {at: 0.3, rgb: 0x081824}, {at: 0.65, rgb: 0x0c2c38}, {at: 1, rgb: 0x144448}];
const EMBER: readonly RampStop[] = [{at: 0, rgb: 0x0c0810}, {at: 0.3, rgb: 0x1c0e1c}, {at: 0.65, rgb: 0x34161e}, {at: 1, rgb: 0x502420}];

export const BACKDROPS: readonly GlowArt[] = [nebula("nebulaViolet", 5, DEEP, 4), nebula("nebulaTeal", 71, TEAL, 4), nebula("nebulaEmber", 137, EMBER, 4)];
export const SKY_OBJECTS: readonly GlowArt[] = [
    planet("planetViolet", 13, 3, 1, {dark: 0x080a18, middle: 0x1e2148, light: 0x484d84, rim: 0x5060c0}, false),
    planet("planetTeal", 10, 9, 4.5, {dark: 0x050f16, middle: 0x14353e, light: 0x3a6c6a, rim: 0x309088}, true),
    planet("planetEmber", 16, 27, 1.4, {dark: 0x0e080e, middle: 0x38191c, light: 0x643c34, rim: 0x90503c}, false),
    asteroid("asteroidLarge", 9, 5), asteroid("asteroidSmall", 5, 17),
    star("starSmall", 0.25), star("starLarge", 1.25),
];

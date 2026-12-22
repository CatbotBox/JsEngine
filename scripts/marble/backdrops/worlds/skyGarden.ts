import {brighter, Color, paint} from "../color";
import {Light} from "../light";
import {clamp, fractalNoise, mix, noise, smoothstep} from "../noise";
import {World} from "../world";
import {LANTERNS, skyGardenProps} from "./skyGardenProps";

const DEEP = paint(0x1d1038), HAZE = paint(0x7a4a9c), DUSK = paint(0xd98ab8);
const STAR_CELLS = 16;
const STAR_PICK = 0.78;
const STAR_GLOW = 5;
const STAR = {pickX: 7.31, pickZ: 5.17, pickLayer: 3.5, inner: 0.05, outer: 0.36, green: 0.85};
const VEIL = {frequency: 0.12, layer: 2, octaves: 3, base: 0.6};
const BANK = {rise: 0.2, from: 3, to: 16, base: 0.06};
const BILLOW = {across: 0.13, up: 0.2, along: 0.16, shiftX: 11, shiftZ: 5, octaves: 4};
const CREST = {from: 0.38, to: 0.68, base: 0.15, falloff: 0.5};
const CLOUD = {threshold: 0.56, contrast: 5, densest: 1.5, foot: 0.2, crown: 0.85};
const LANTERN_POWER = 4.5;
const CLOUD_BOTTOM = -13;
const CLOUD_TOP = -2.5;
const CREST_HEIGHT = 0.8;

const lights: readonly Light[] = [
    {x: -46, y: 34, z: -30, radius: 6, power: brighter(paint(0xffa08c), 6800), beamOrNull: null},
    ...LANTERNS.map(({x, y, z}): Light => ({x, y, z, radius: 0.34, power: brighter(paint(0xff8a4a), LANTERN_POWER), beamOrNull: null})),
];

function skyColor(x: number, y: number, z: number): Color {
    if (y > 0) return [mix(HAZE[0], DUSK[0], y), mix(HAZE[1], DUSK[1], y), mix(HAZE[2], DUSK[2], y)];
    const across = x / -y * STAR_CELLS, down = z / -y * STAR_CELLS;
    const cellX = Math.floor(across), cellZ = Math.floor(down);
    const isStar = noise(cellX * STAR.pickX, cellZ * STAR.pickZ, STAR.pickLayer) > STAR_PICK;
    const spot = Math.hypot(across - cellX - 0.5, down - cellZ - 0.5);
    const star = isStar ? STAR_GLOW * (1 - smoothstep(STAR.inner, STAR.outer, spot)) : 0;
    const veil = fractalNoise(across * VEIL.frequency, VEIL.layer, down * VEIL.frequency, VEIL.octaves) + VEIL.base;
    return [DEEP[0] * veil + star, DEEP[1] * veil + star * STAR.green, DEEP[2] * veil + star];
}

function cloudDensity(x: number, y: number, z: number): number {
    const height = (y - CLOUD_BOTTOM) / (CLOUD_TOP - CLOUD_BOTTOM);
    const bank = BANK.rise * smoothstep(BANK.from, BANK.to, Math.abs(x)) + BANK.base;
    const billow = fractalNoise(x * BILLOW.across + BILLOW.shiftX, y * BILLOW.up, z * BILLOW.along + BILLOW.shiftZ, BILLOW.octaves);
    const crest = CREST_HEIGHT * smoothstep(CREST.from, CREST.to, billow) + CREST.base;
    const body = clamp((billow + bank - CLOUD.threshold - CREST.falloff * Math.max(0, height - crest)) * CLOUD.contrast, 0, CLOUD.densest);
    return body * smoothstep(0, CLOUD.foot, height) * (1 - smoothstep(CLOUD.crown, 1, height));
}

export function skyGarden(): World {
    return {
        props: skyGardenProps(),
        lights,
        sky: skyColor,
        mediumOrNull: {
            bottomY: CLOUD_BOTTOM, topY: CLOUD_TOP, steps: 22, shadowSteps: 6, shadowStepUnits: 0.9,
            scatter: paint(0xf6e4f4), bottomAmbient: brighter(paint(0x3a2070), 0.6), topAmbient: brighter(paint(0x8a5cb8), 0.5),
            density: cloudDensity,
        },
        lens: {distance: 26, focusDistance: 18, apertureRadius: 0.6},
        grade: {key: paint(0x6b3a86), keyShare: 0.2, saturation: 1.15, meanLuma: 56, centerShade: 0.35, bloomShare: 0.16},
    };
}

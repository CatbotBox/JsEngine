import {Color, paint} from "../color";
import {fractalNoise, noise, smoothstep} from "../noise";
import {unitHash} from "../random";
import {hexagonDistance, Shape, shape, slabDistance} from "../shapes";
import {Material, MATTE} from "../surface";

const COLUMN_ROUND = 0.14;
const CORNER_REACH = 1.16;
const DETAIL_OCTAVES = 3;
const BASALT_TONE = {base: 0.6, spread: 0.8, stride: 3.7, row: 1.5, layer: 2.5};
const BASALT_PATCH = {frequency: 0.8, warmFrom: 0.4, warmTo: 0.7, sootFrom: 0.55, sootTo: 0.3, soot: 0.6};
const SWIRL = {across: 0.4, along: 0.25, wander: 1.4};
const SKIN = {across: 0.8, along: 0.45, bendAcross: 4, bendAlong: 2, layer: 4, from: 0.42, to: 0.62, cover: 0.8};
const RESTING_GLOW = 0.25;
const CORE_GLOW = 1.6;
const STONE_TONE = {base: 0.55, spread: 0.9};
const FLAT_FACING = 0.5;
const MORTAR = {half: 0.07, shade: 0.6};
const WINDOW_HALF = {across: 0.14, up: 0.17};
const STONE_COURSE = 0.8;
const LIT_WINDOWS = 0.07;
const STOREY = 1.9;
const WINDOW_PITCH = 1.1;
const BASALT = paint(0x3a2c3a), BASALT_WARM = paint(0x4c3038), SOOT = paint(0x1c151c);
const LAVA_DEEP = paint(0xb81c08), LAVA_HOT = paint(0xffa236), CRUST = paint(0x1c0f10);
const WINDOW = paint(0xff9a40);

export function basaltColumn(radius: number, halfY: number): Shape {
    return shape(radius * CORNER_REACH, halfY, radius * CORNER_REACH, (x, y, z) => slabDistance(hexagonDistance(x, z, radius), y, halfY, COLUMN_ROUND));
}

export function basalt(seed: number): Material {
    const tone = BASALT_TONE.base + BASALT_TONE.spread * noise(seed * BASALT_TONE.stride, BASALT_TONE.row, BASALT_TONE.layer);
    return surface => {
        const patch = fractalNoise(surface.worldX * BASALT_PATCH.frequency, surface.worldY * BASALT_PATCH.frequency, surface.worldZ * BASALT_PATCH.frequency, DETAIL_OCTAVES);
        surface.setColor(BASALT);
        surface.blend(BASALT_WARM, smoothstep(BASALT_PATCH.warmFrom, BASALT_PATCH.warmTo, patch));
        surface.blend(SOOT, smoothstep(BASALT_PATCH.sootFrom, BASALT_PATCH.sootTo, patch) * BASALT_PATCH.soot);
        surface.shade(tone);
        surface.setFinish(MATTE);
    };
}

export function lava(strength: number, halfFlow: number, distanceToFlow: (x: number, z: number) => number): Material {
    return surface => {
        const x = surface.worldX, z = surface.worldZ;
        const swirl = fractalNoise(x * SWIRL.across, 0, z * SWIRL.along, DETAIL_OCTAVES);
        const crust = smoothstep(SKIN.from, SKIN.to, fractalNoise(x * SKIN.across + swirl * SKIN.bendAcross, SKIN.layer, z * SKIN.along + swirl * SKIN.bendAlong, DETAIL_OCTAVES));
        const heat = (1 - smoothstep(0, halfFlow, distanceToFlow(x, z) + (swirl - 0.5) * SWIRL.wander)) * (1 - SKIN.cover * crust);
        surface.setColor(CRUST);
        surface.setFinish(MATTE);
        surface.setGlow(LAVA_DEEP, strength * (RESTING_GLOW + heat));
        surface.glowRed += LAVA_HOT[0] * strength * heat * heat * CORE_GLOW;
        surface.glowGreen += LAVA_HOT[1] * strength * heat * heat * CORE_GLOW;
        surface.glowBlue += LAVA_HOT[2] * strength * heat * heat * CORE_GLOW;
    };
}

export function masonry(color: Color, seed: number, windowGlow: number): Material {
    return surface => {
        const patch = fractalNoise(surface.x + seed, surface.y, surface.z + seed, DETAIL_OCTAVES);
        surface.setColor(color);
        surface.shade(STONE_TONE.base + STONE_TONE.spread * patch);
        surface.setFinish(MATTE);
        if (Math.abs(surface.normalY) > FLAT_FACING) return;
        const course = surface.y / STONE_COURSE;
        if (Math.abs(course - Math.round(course)) < MORTAR.half) surface.shade(MORTAR.shade);
        const storey = surface.y / STOREY, slot = (Math.abs(surface.normalZ) > Math.abs(surface.normalX) ? surface.x : surface.z) / WINDOW_PITCH;
        const isLit = unitHash(Math.round(slot), Math.round(storey), seed) < LIT_WINDOWS;
        if (isLit && Math.abs(slot - Math.round(slot)) < WINDOW_HALF.across && Math.abs(storey - Math.round(storey)) < WINDOW_HALF.up) surface.setGlow(WINDOW, windowGlow);
    };
}

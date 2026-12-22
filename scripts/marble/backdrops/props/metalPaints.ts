import {Color, paint} from "../color";
import {fractalNoise, noise, smoothstep} from "../noise";
import {box, length2, Shape} from "../shapes";
import {Finish, Material, SATIN, WORN_METAL} from "../surface";

const RUST = paint(0x5a3322);
const GRIME = paint(0x101c20);
const BARE_STEEL = paint(0x8fa3a6);
const DETAIL_OCTAVES = 4;
const COAT = {frequency: 0.6, base: 0.75, spread: 0.5, grimeFrom: 0.5, grimeTo: 0.75, grime: 0.6};
const RUSTING = {frequency: 5, from: 0.62, wearShift: 0.15, to: 0.72, patchShare: 0.75};
const WORN = {frequency: 0.8, grimeFrom: 0.45, grimeTo: 0.7, grime: 0.65};
const PLATE_HALF_Y = 0.25;
const PLATE_ROUND = 0.08;
const PLATE_WEAR = 0.8;
const SEAM = {width: 0.09, shade: 0.3};
const RIVET = {pitch: 1.3, inset: 0.45, inner: 0.12, outer: 0.17, shadow: 0.26, shine: 0.6, shade: 0.5};

export function paintedMetal(color: Color, wear: number, seed: number): Material {
    return surface => {
        const patch = fractalNoise(surface.x * COAT.frequency + seed, surface.y * COAT.frequency, surface.z * COAT.frequency + seed, DETAIL_OCTAVES);
        const fine = noise(surface.x * RUSTING.frequency + seed, surface.y * RUSTING.frequency, surface.z * RUSTING.frequency);
        surface.setColor(color);
        surface.shade(COAT.base + COAT.spread * patch);
        surface.blend(GRIME, smoothstep(COAT.grimeFrom, COAT.grimeTo, patch) * COAT.grime);
        surface.blend(RUST, smoothstep(RUSTING.from - wear * RUSTING.wearShift, RUSTING.to, patch * RUSTING.patchShare + fine * (1 - RUSTING.patchShare)) * wear);
        surface.setFinish(SATIN);
    };
}

export function wornMetal(color: Color, seed: number, finish: Finish = WORN_METAL): Material {
    return surface => {
        const patch = fractalNoise(surface.x * WORN.frequency + seed, surface.y, surface.z * WORN.frequency, DETAIL_OCTAVES);
        surface.setColor(color);
        surface.blend(GRIME, smoothstep(WORN.grimeFrom, WORN.grimeTo, patch) * WORN.grime);
        surface.setFinish(finish);
    };
}

export function deckPlate(halfX: number, halfZ: number): Shape {
    return box(halfX, PLATE_HALF_Y, halfZ, PLATE_ROUND);
}

export function rivetedPaint(color: Color, halfX: number, halfZ: number, seed: number): Material {
    const base = paintedMetal(color, PLATE_WEAR, seed);
    return surface => {
        base(surface);
        const edgeX = halfX - Math.abs(surface.x), edgeZ = halfZ - Math.abs(surface.z);
        if (Math.min(edgeX, edgeZ) < SEAM.width) surface.shade(SEAM.shade);
        const along = edgeX < edgeZ ? surface.z : surface.x;
        const rivet = length2(Math.min(edgeX, edgeZ) - RIVET.inset, along - Math.round(along / RIVET.pitch) * RIVET.pitch);
        surface.blend(BARE_STEEL, (1 - smoothstep(RIVET.inner, RIVET.outer, rivet)) * RIVET.shine);
        if (rivet > RIVET.outer && rivet < RIVET.shadow) surface.shade(RIVET.shade);
    };
}

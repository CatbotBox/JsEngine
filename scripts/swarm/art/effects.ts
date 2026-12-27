import {Color} from "../../../src/engine/rendering";
import {cloudNoise} from "./noise";
import {bandColor} from "./shots";
import type {FlatArt} from "./shots";

const QUARTER_TURN = Math.PI / 2;
const NO_WRAP = 4096;
const FIRE = [Color.hex("#fff8d0"), Color.hex("#ffc840"), Color.hex("#f06820"), Color.hex("#902030")] as const;
const SMOKE_RGB = Color.hex("#401828");
const DIM_SHARD_RGB = Color.hex("#a8a8a8");

function easedOut(cycle: number): number {
    return 1 - (1 - cycle) ** 2.6;
}

function lumps(x: number, y: number, scale: number, seed: number): number {
    return cloudNoise(x * scale + 64, y * scale + 64, NO_WRAP, NO_WRAP, 2, seed) - 0.5;
}

function burst(name: string, sizeUnits: number, frames: number, seed: number): FlatArt {
    const reach = sizeUnits * 0.38;
    return {
        name, widthUnits: sizeUnits, heightUnits: sizeUnits, headings: 1, frames,
        colorAt: cycle => {
            const radius = reach * (0.35 + 0.65 * easedOut(cycle)), hollow = cycle < 0.35 ? -reach : reach * (cycle - 0.35) * 1.5;
            return (x, y) => {
                const distance = Math.hypot(x, y) + lumps(x, y, 2.4 / reach, seed) * reach * (0.5 + cycle * 0.5);
                if (distance > radius || distance < hollow) return undefined;
                const coolness = distance / radius * 1.6 + cycle * 3.6 - 0.5 + lumps(x, y, 4 / reach, seed + 7) * 2;
                return FIRE[Math.max(0, Math.floor(coolness))] ?? SMOKE_RGB;
            };
        },
    };
}

function shockwave(name: string, radiusUnits: number): FlatArt {
    return {
        name, widthUnits: radiusUnits * 2 + 4, heightUnits: radiusUnits * 2 + 4, headings: 1, frames: 7,
        colorAt: cycle => {
            const radius = radiusUnits * (0.18 + 0.82 * easedOut(cycle + 1 / 7)), thickness = 0.5 + 2 * (1 - cycle);
            const [core, middle, edge] = cycle < 0.5 ? FIRE : FIRE.slice(1);
            return (x, y) => {
                const offset = Math.abs(Math.hypot(x, y) - radius + lumps(x, y, 0.35, 31) * 1.6);
                return bandColor(offset, [{reach: thickness * 0.35, rgb: core}, {reach: thickness * 0.75, rgb: middle}, {reach: thickness * 1.15, rgb: edge}]);
            };
        },
    };
}

function shrinkingDisc(name: string, sizeUnits: number, frames: number, coreRgb: Color, edgeRgb: Color): FlatArt {
    return {
        name, widthUnits: sizeUnits, heightUnits: sizeUnits, headings: 1, frames,
        colorAt: cycle => {
            const reach = sizeUnits * 0.5 * (1 - cycle * 0.8);
            return (x, y) => bandColor(Math.hypot(x, y), [{reach: reach * 0.55, rgb: coreRgb}, {reach, rgb: edgeRgb}]);
        },
    };
}

function expandingRing(name: string, sizeUnits: number, frames: number, brightRgb: Color, darkRgb: Color, segments: number): FlatArt {
    return {
        name, widthUnits: sizeUnits, heightUnits: sizeUnits, headings: 1, frames,
        colorAt: cycle => {
            const radius = sizeUnits * 0.42 * easedOut(cycle + 1 / frames), thickness = 0.65 - cycle * 0.35;
            return (x, y) => {
                const distance = Math.hypot(x, y), onSegment = Math.cos(Math.atan2(y, x) * segments + cycle * 2.4) > -0.35;
                if (onSegment && Math.abs(distance - radius) < thickness) return cycle < 0.6 ? brightRgb : darkRgb;
                return !onSegment && Math.abs(distance - radius * 0.72) < 0.3 ? darkRgb : undefined;
            };
        },
    };
}

const SHARD: FlatArt = {
    name: "shard", widthUnits: 2, heightUnits: 2, headings: 1, frames: 4,
    colorAt: cycle => {
        const cos = Math.cos(cycle * QUARTER_TURN * 2), sin = Math.sin(cycle * QUARTER_TURN * 2), length = cycle < 0.5 ? 0.9 : 0.6;
        return (x, y) => Math.abs(x * cos + y * sin) < length && Math.abs(y * cos - x * sin) < 0.4 ? cycle < 0.5 ? Color.WHITE : DIM_SHARD_RGB : undefined;
    },
};

export const EFFECTS: readonly FlatArt[] = [
    burst("explosion", 9, 8, 3),
    burst("bigExplosion", 16, 8, 11),
    shrinkingDisc("thrust", 3, 6, Color.WHITE, Color.hex("#8890a0")),
    shrinkingDisc("muzzle", 3.5, 3, Color.WHITE, Color.hex("#ffb030")),
    expandingRing("shipHit", 13, 6, Color.hex("#ffa0a0"), Color.hex("#e03848"), 6),
    expandingRing("augmentPicked", 15, 7, Color.hex("#e8c8ff"), Color.hex("#9858e8"), 5),
    expandingRing("magazineFull", 9, 5, Color.hex("#c8ffe8"), Color.hex("#30c890"), 4),
    SHARD,
];

export const SHOCKWAVES: readonly FlatArt[] = [shockwave("shockwave", 18), shockwave("shockwave25", 25), shockwave("shockwave35", 35), shockwave("shockwave49", 49)];

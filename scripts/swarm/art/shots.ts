import {Color} from "../../../src/engine/rendering";
import {capsule, circle, polygon, union} from "./shapes";
import type {Shape} from "./shapes";
import type {ColorAt} from "./painter";

export interface FlatArt {
    readonly name: string;
    readonly widthUnits: number;
    readonly heightUnits: number;
    readonly headings: number;
    readonly frames: number;
    colorAt(cycle: number): ColorAt;
}

export interface Band {
    readonly reach: number;
    readonly rgb: Color;
}

const SHOT_HEADINGS = 32;

export function bandColor(distance: number, bands: readonly Band[]): Color | undefined {
    return bands.find(band => distance <= band.reach)?.rgb;
}

function bolt(name: string, sizeUnits: number, shape: Shape, bands: readonly Band[]): FlatArt {
    return {name, widthUnits: sizeUnits, heightUnits: sizeUnits, headings: SHOT_HEADINGS, frames: 1, colorAt: () => (x, y) => bandColor(shape(x, y), bands)};
}

const BULLET = bolt("bullet", 5, capsule([-1, 0], [0.9, 0], 0.3), [{reach: 0, rgb: Color.hex("#fff8c0")}, {reach: 0.34, rgb: Color.hex("#e08818")}]);
const HEAVY_BULLET = bolt("heavyBullet", 6, union(circle(0.5, 0, 0.9), polygon([[0.6, 0.85], [-2.1, 0], [0.6, -0.85]])), [{reach: -0.45, rgb: Color.hex("#fff4d0")}, {reach: 0, rgb: Color.hex("#ff8828")}, {reach: 0.36, rgb: Color.hex("#a82808")}]);
const NEEDLE_BULLET = bolt("needleBullet", 6, capsule([-1.9, 0], [1.9, 0], 0.2), [{reach: 0, rgb: Color.hex("#d8f8ff")}, {reach: 0.32, rgb: Color.hex("#2878d0")}]);

const ENEMY_SHOT_RGB = Color.hex("#ff40d0");
const ENEMY_SHOT_EDGE_RGB = Color.hex("#780068");
const ENEMY_SHOT: FlatArt = {
    name: "enemyShot", widthUnits: 5, heightUnits: 5, headings: 1, frames: 2,
    colorAt: cycle => (x, y) => bandColor(Math.hypot(x, y), [{reach: cycle === 0 ? 0.75 : 0.4, rgb: Color.WHITE}, {reach: 1.3, rgb: ENEMY_SHOT_RGB}, {reach: 1.85, rgb: ENEMY_SHOT_EDGE_RGB}]),
};

const AIM_MARKER: FlatArt = {
    name: "aimMarker", widthUnits: 3.5, heightUnits: 3.5, headings: 1, frames: 1,
    colorAt: () => (x, y) => {
        const across = Math.min(Math.abs(x), Math.abs(y)), along = Math.max(Math.abs(x), Math.abs(y));
        return along < 0.25 || across < 0.25 && along > 0.9 ? Color.WHITE : undefined;
    },
};

export const SHOTS: readonly FlatArt[] = [BULLET, HEAVY_BULLET, NEEDLE_BULLET, ENEMY_SHOT, AIM_MARKER];

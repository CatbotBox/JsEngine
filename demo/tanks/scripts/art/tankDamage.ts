import {mixedRgb, scaledRgb} from "../look/pixelCanvas";
import {box, disc, inPixels, line} from "./artKit";
import type {ArtFrame, ArtPart} from "./artParts";
import type {ArtPoint} from "./artShapes";
import {Color} from "@jsengine/engine/rendering";
import {TankModel} from "../../generated/resources";

const SOOT_RGB = Color.hex("#14110f");
const EMBER_RGB = Color.hex("#ff7a1e");
const SOOT_OPACITY = 0.6;
const CHAR_RGB = Color.hex("#4b423b");
const CHAR_SHARE = 0.72;
const CHAR_TONE = 0.95;
const NO_TINT = Color.BLACK;

export const WRECK_TURRET_SHIFT: ArtFrame = {x: -1 / 3, y: 2 / 3, turnRad: 0.5, tint: NO_TINT};

function soot(x: number, y: number, radius: number): ArtPart {
    return inPixels(disc(x, y, radius, {rgb: SOOT_RGB, opacity: SOOT_OPACITY}));
}

function crack(...points: readonly ArtPoint[]): readonly ArtPart[] {
    return points.slice(1).map((to, index) => inPixels(line(points[index], to, 0, {rgb: SOOT_RGB})));
}

function hole(x: number, y: number, half: number): readonly ArtPart[] {
    return [inPixels(box(x, y, half, half, 0, {rgb: SOOT_RGB})), inPixels(box(x, y, half / 2, half / 2, 0, {rgb: EMBER_RGB}))];
}

const FIRST_DAMAGE: readonly ArtPart[] = [soot(8, 7, 4), ...crack([12, 5], [7, 6.5], [6, 11], [2, 12]), ...hole(8, 7, 1.5)];
const SECOND_DAMAGE: readonly ArtPart[] = [soot(-8, -8, 5.5), ...crack([-3, -7], [-7, -8], [-13, -6]), ...crack([10, -4], [6, -7], [1, -7]), ...hole(-8, -9, 2.5), ...hole(6, -7, 1.5)];
const WRECK_DAMAGE: readonly ArtPart[] = [soot(0, 0, 7), ...hole(-8, 2, 2.5), ...hole(6, -4, 1.5), ...hole(2, 6, 1)];
const HEAVY_DAMAGE: readonly (readonly ArtPart[])[] = [[], FIRST_DAMAGE, [...FIRST_DAMAGE, ...SECOND_DAMAGE]];

export function tankDamageParts(model: TankModel, damage: number): readonly ArtPart[] {
    if (!Number.isFinite(damage)) return WRECK_DAMAGE;
    const levels = model === TankModel.Heavy ? HEAVY_DAMAGE : HEAVY_DAMAGE.slice(0, 2);
    return levels[Math.min(levels.length - 1, damage)];
}

export function wreckParts(parts: readonly ArtPart[]): readonly ArtPart[] {
    return parts.map(({stripes, mix, rgb, ...part}): ArtPart => ({
        ...part,
        ...(stripes === undefined ? {} : {stripes: {...stripes, light: 0.7}}),
        rgb: scaledRgb(rgb === undefined ? CHAR_RGB : mixedRgb(rgb, CHAR_RGB, CHAR_SHARE), CHAR_TONE),
    }));
}

import {FULL_TURN_RAD, Random} from "@jsengine/engine/math";
import {Color} from "@jsengine/engine/rendering";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {DIRECTIONS} from "../directions";
import {ArtCanvas} from "./artCanvas";
import {blob, box, crackFrom, disc, inPixels, line, PIXEL_UNITS, pixelRows, polygon, ring, scattered} from "./artKit";
import {paintParts, PLAIN_FRAME, SMOOTH_FRAME} from "./artParts";
import type {ArtPart} from "./artParts";

export const CRATE_VARIANTS = 4;
export const PICKUP_FRAMES = 8;

const OUTLINE_RGB = Color.hex("#14100c");
const SHADOW_OPACITY = 0.42;
const SHADOW_COLUMNS = 2;
const SHADOW_ROWS = 3;
const WHITE = Color.hex("#ffffff");
const HOLE_RGB = Color.hex("#1c130b");
const BROKEN_WOOD_RGB = Color.hex("#efcf98");
const CRATE_SEED = 31;
const CRATE_CANVAS_UNITS = 6.4;
const CRATE_HALF_PIXELS = 9;
const PLANKS = 4;
const RELIEF = 0.22;

interface CrateWood {
    readonly plankRgb: Color;
    readonly frameRgb: Color;
    readonly metalRgb: Color;
}

const CRATE_WOODS: readonly CrateWood[] = [
    {plankRgb: Color.hex("#a06a38"), frameRgb: Color.hex("#d0964f"), metalRgb: Color.hex("#8b949c")},
    {plankRgb: Color.hex("#8c5c34"), frameRgb: Color.hex("#b98148"), metalRgb: Color.hex("#b08a48")},
    {plankRgb: Color.hex("#6c7548"), frameRgb: Color.hex("#929c62"), metalRgb: Color.hex("#666c72")},
    {plankRgb: Color.hex("#b08250"), frameRgb: Color.hex("#8a5832"), metalRgb: Color.hex("#8b949c")},
];
const MARKING = ["wwwwwwww", "wwwrrwww", "wwrrrrww", "wrrwwrrw", "wrrrrrrw", "wwwwwwww"];

function planks(wood: CrateWood, upright: boolean): readonly ArtPart[] {
    return scattered(PLANKS, index => {
        const offset = index * 3 - 5, style = {rgb: wood.plankRgb, tone: index % 2 === 0 ? 1 : 0.88};
        return [upright ? box(offset, 0, 1, 6, 0, style) : box(0, offset, 6, 1, 0, style)];
    });
}

function crateFace(variant: number): readonly ArtPart[] {
    const wood = CRATE_WOODS[variant], rail = {rgb: wood.frameRgb, relief: RELIEF}, brace = {rgb: wood.frameRgb, tone: 0.94, casts: true} as const;
    const frame = [box(-7.5, 0, 1.5, 9, 0, rail), box(7.5, 0, 1.5, 9, 0, rail), box(0, -7.5, 9, 1.5, 0, rail), box(0, 7.5, 9, 1.5, 0, rail)];
    const corners = [-7.5, 7.5].flatMap(x => [-7.5, 7.5].flatMap(y => [box(x, y, 1.5, 1.5, 0, {rgb: wood.metalRgb, relief: RELIEF}), box(x, y, 0.5, 0.5, 0, {rgb: HOLE_RGB})]));
    const braces = [
        [line([-6, -6], [6, 6], 1.1, brace), line([6, -6], [-6, 6], 1.1, brace)],
        [box(0, 0, 6, 1.5, 0, {...brace, relief: RELIEF}), ...[-3.5, 3.5].map(x => box(x, 0, 0.5, 0.5, 0, {rgb: HOLE_RGB}))],
        [],
        [line([-6, 6], [6, -6], 1.5, brace)],
    ][variant];
    return [box(0, 0, CRATE_HALF_PIXELS, CRATE_HALF_PIXELS, 0, {rgb: HOLE_RGB}), ...planks(wood, variant % 2 === 1), ...braces, ...frame, ...corners].map(inPixels);
}

function crateMarking(variant: number): readonly ArtPart[] {
    return variant === 2 ? pixelRows(MARKING, {w: {rgb: Color.hex("#dcd8bc")}, r: {rgb: Color.hex("#9a3a28")}}) : [];
}

function crateDamage(damage: number, random: Random): readonly ArtPart[] {
    if (damage <= 0) return [];
    const hole = (x: number, y: number, radius: number): readonly ArtPart[] => [blob(random, x, y, radius + 1, 8, 0.3, {rgb: BROKEN_WOOD_RGB}), blob(random, x, y, radius, 8, 0.3, {rgb: HOLE_RGB})];
    const light = [...hole(4, -3, 2.4), ...crackFrom(random, 3, -2, 4, 2.6, HOLE_RGB), ...crackFrom(random, -7, 2, 3, 2.2, HOLE_RGB)];
    const heavy = damage === 1 ? [] : [...hole(-4, 3, 4.2), ...hole(8, 6, 2.4), box(-7.5, -5, 1.5, 2, 0, {rgb: HOLE_RGB}), ...crackFrom(random, -2, -9, 4, 2.6, HOLE_RGB), line([-6, 6], [-1, 3], 0.6, {rgb: BROKEN_WOOD_RGB})];
    return [...light, ...heavy].map(inPixels);
}

export function drawnCrate(variant: number, damage: number, shiftUnits: number, whiten: number, pixelsPerUnit: number): SpriteImage {
    const canvas = new ArtCanvas(CRATE_CANVAS_UNITS, CRATE_CANVAS_UNITS, pixelsPerUnit), random = new Random(CRATE_SEED + variant), frame = {...PLAIN_FRAME, x: shiftUnits}, half = CRATE_HALF_PIXELS * PIXEL_UNITS;
    paintParts(canvas, [...crateFace(variant), ...crateMarking(variant)], frame);
    paintParts(canvas, crateDamage(damage, random), {...frame, clipHalfUnits: half});
    if (whiten > 0) paintParts(canvas, [box(0, 0, half, half, 0, {rgb: WHITE, opacity: whiten})], frame);
    canvas.outlineBeneath(OUTLINE_RGB);
    canvas.shadowBeneath(SHADOW_COLUMNS, SHADOW_ROWS, SHADOW_OPACITY);
    return canvas.toTrimmedImage();
}

export function drawnShell(direction: number, radiusUnits: number, coreRgb: Color, glowRgb: Color, pixelsPerUnit: number): SpriteImage {
    const canvas = new ArtCanvas(radiusUnits * 6, radiusUnits * 6, pixelsPerUnit), r = radiusUnits, turnRad = direction * FULL_TURN_RAD / DIRECTIONS;
    paintParts(canvas, [disc(0, 0, r * 0.95, {rgb: glowRgb, soft: r * 0.6, opacity: 0.45})], SMOOTH_FRAME);
    paintParts(canvas, [
        polygon([[-2.5 * r, 0], [-0.1 * r, 0.6 * r], [-0.1 * r, -0.6 * r]], 0, {rgb: glowRgb, tone: 0.75, opacity: 0.8}),
        disc(0, 0, r * 0.8 + PIXEL_UNITS, {rgb: OUTLINE_RGB}),
        disc(0, 0, r * 0.8, {rgb: glowRgb, relief: RELIEF}),
        disc(0, 0, r * 0.45, {rgb: coreRgb}),
    ], {...PLAIN_FRAME, turnRad});
    return canvas.toTrimmedImage();
}

const PICKUP_ICONS: readonly (readonly string[])[] = [
    ["....##....", "##..##..##", "##..##..##", "##..##..##", "##..##..##", "##..++..##", "++..++..++", "++......++"],
    ["......####", ".......###", "#.....####", "##...##..#", ".##.##....", "..###.....", "...#......", "++++++++++"],
    [".####++++.", "#####+++++", "#####+++++", "#####+++++", "#####+++++", ".####++++.", ".####++++.", "..###+++..", "...##++...", "....#+...."],
    ["++...##...", ".++...##..", "..++...##.", "...++...##", "...++...##", "..++...##.", ".++...##..", "++...##..."],
    ["....##....", "....##....", "##..##..##", "##..##..##", ".#..##..#.", ".+..++..+.", "..+.++.+..", "..+.++.+..", "...++++...", "....++...."],
];

export function drawnPickup(kind: number, tint: Color, frame: number, pixelsPerUnit: number): SpriteImage {
    const canvas = new ArtCanvas(7.4, 7.4, pixelsPerUnit), pulse = (1 - Math.cos(frame / PICKUP_FRAMES * FULL_TURN_RAD)) / 2, tinted = {...PLAIN_FRAME, tint};
    paintParts(canvas, [disc(0, 0, 1.9 + pulse * 0.25, {soft: 1, opacity: 0.3 + pulse * 0.2})], {...SMOOTH_FRAME, tint});
    paintParts(canvas, [
        ring(0, 0, 11 + pulse * 2, 0.5, {opacity: 0.85 - pulse * 0.45}),
        disc(1, 2, 9, {rgb: Color.BLACK, opacity: SHADOW_OPACITY}),
        disc(0, 0, 9, {rgb: OUTLINE_RGB}),
        disc(0, 0, 8, {tone: 0.95, relief: 0.3}),
        disc(0, 0, 6.6, {tone: 0.24}),
    ].map(inPixels), tinted);
    paintParts(canvas, pixelRows(PICKUP_ICONS[kind % PICKUP_ICONS.length], {"#": {mix: 0.65}, "+": {tone: 0.8}}), tinted);
    return canvas.toTrimmedImage();
}

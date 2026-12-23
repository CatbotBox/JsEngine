import {FULL_TURN_RAD, Random} from "@jsengine/engine/math";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {DIRECTIONS} from "../directions";
import {ArtCanvas} from "./artCanvas";
import {blob, box, crackFrom, disc, line, PIXEL_UNITS, scattered} from "./artKit";
import {paintParts, PLAIN_FRAME} from "./artParts";
import type {ArtPart} from "./artParts";

export const DECAL_VARIANTS = 3;

const WHITE = 0xffffff;
const SOOT_RGB = 0x0b0a09;
const CHIPPED_RGB = 0xc9c2b6;
const HOLE_RGB = 0x1b1816;
const WOOD_RGB = 0xb0804c;
const SEED = 53;

function drawn(sizeUnits: number, parts: readonly ArtPart[], direction: number, pixelsPerUnit: number): SpriteImage {
    const canvas = new ArtCanvas(sizeUnits, sizeUnits, pixelsPerUnit);
    paintParts(canvas, parts, {...PLAIN_FRAME, turnRad: direction * FULL_TURN_RAD / DIRECTIONS});
    return canvas.toTrimmedImage();
}

export function drawnTreadMark(direction: number, pixelsPerUnit: number): SpriteImage {
    return drawn(2.4, [box(0, 0, 0.6, 0.5, 0, {rgb: WHITE, opacity: 0.24}), ...[-0.4, 0.2].map(x => box(x, 0, 0.1, 0.5, 0, {rgb: WHITE, opacity: 0.5}))], direction, pixelsPerUnit);
}

export function drawnShellTrail(direction: number, pixelsPerUnit: number): SpriteImage {
    return drawn(2.4, [line([-0.5, 0], [0.4, 0], 0.3, {rgb: WHITE, opacity: 0.45}), line([-0.4, 0], [0.4, 0], 0.1, {rgb: WHITE, opacity: 0.8})], direction, pixelsPerUnit);
}

export function drawnScorch(variant: number, pixelsPerUnit: number): SpriteImage {
    const random = new Random(SEED + variant);
    return drawn(11, [
        blob(random, 0, 0, 3, 14, 0.4, {rgb: SOOT_RGB, opacity: 0.28}),
        blob(random, 0, 0, 1.9, 11, 0.4, {rgb: SOOT_RGB, opacity: 0.32}),
        ...scattered(9, () => {
            const angle = random.next() * FULL_TURN_RAD, away = random.between(3, 4.4);
            return [disc(Math.cos(angle) * away, Math.sin(angle) * away, random.between(0.12, 0.3), {rgb: SOOT_RGB, opacity: 0.4})];
        }),
        ...scattered(3, () => crackFrom(random, 0, 0, 4, 0.6, SOOT_RGB).map(part => ({...part, opacity: 0.6}))),
    ], 0, pixelsPerUnit);
}

export function drawnWallMark(variant: number, pixelsPerUnit: number): SpriteImage {
    const random = new Random(SEED * 2 + variant);
    return drawn(2.4, [
        blob(random, 0, 0, 0.7, 8, 0.3, {rgb: CHIPPED_RGB}),
        blob(random, 0.05, 0.05, 0.45, 7, 0.25, {rgb: HOLE_RGB}),
        ...crackFrom(random, 0, 0, 3, 0.4, HOLE_RGB),
    ], 0, pixelsPerUnit);
}

export function drawnSplinterPile(variant: number, pixelsPerUnit: number): SpriteImage {
    const random = new Random(SEED * 3 + variant);
    return drawn(7, scattered(9, () => {
        const angle = random.next() * FULL_TURN_RAD, away = random.between(0.3, 2.3), x = Math.cos(angle) * away, y = Math.sin(angle) * away, turn = random.next() * FULL_TURN_RAD, half = random.between(0.25, 0.7);
        const reachX = Math.cos(turn) * half, reachY = Math.sin(turn) * half;
        return [
            line([x - reachX, y - reachY + PIXEL_UNITS], [x + reachX, y + reachY + PIXEL_UNITS], 0, {rgb: SOOT_RGB, opacity: 0.55}),
            line([x - reachX, y - reachY], [x + reachX, y + reachY], 0, {rgb: WOOD_RGB, tone: random.between(0.65, 1.05)}),
        ];
    }), 0, pixelsPerUnit);
}

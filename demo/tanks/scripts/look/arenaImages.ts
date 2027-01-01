import {Random} from "@jsengine/engine/math";
import type {Color} from "@jsengine/engine/rendering";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import type {LookConfig} from "../../generated/resources";
import {NO_BLOCK} from "../arenaBlocks";
import type {ArenaBlocks} from "../arenaBlocks";
import {PixelCanvas, scaledRgb} from "./pixelCanvas";

const BEVEL_MIN_PIXELS = 3;
const FIRST_PIXEL = 0;
const PIXEL_CENTRE_UNITS = 0.5;
const PROBE_HALF_UNITS = 0.25;
const SHADOW_OFFSET_UNITS = 1;
const LAST_PIXEL_OFFSET = 1;
const HALVES = 2;
const ON_LINE = 0;
const WHOLE = 1;
const UNIT_HASH_RANGE = 0x100000000;
const HASH_X_PRIME = 73856093;
const HASH_Y_PRIME = 19349663;
const HASH_MIX_PRIME = 0x9e3779b1;
const HASH_SHIFT = 15;
const AS_UNSIGNED = 0;
const LAYOUT_SEED_START = 0x811c9dc5;
const LAYOUT_STEPS_PER_UNIT = 2;
const CRACK_DIRECTIONS_X = [1, 1, 0, -1, -1, -1, 0, 1];
const CRACK_DIRECTIONS_Y = [0, 1, 1, 1, 0, -1, -1, -1];
const CRACK_TURN_CHANCE = 0.35;
const CRACK_TURN_STEPS = 1;
const TURN_EITHER_WAY = 0.5;

function wrapped(value: number, period: number): number {
    return ((value % period) + period) % period;
}

function unitHash(x: number, y: number, seed: number): number {
    let hash = Math.imul(x, HASH_X_PRIME) ^ Math.imul(y, HASH_Y_PRIME) ^ seed;
    hash = Math.imul(hash ^ (hash >>> HASH_SHIFT), HASH_MIX_PRIME);
    return ((hash ^ (hash >>> HASH_SHIFT)) >>> AS_UNSIGNED) / UNIT_HASH_RANGE;
}

export function layoutSeedOf(blocks: ArenaBlocks): number {
    let seed = LAYOUT_SEED_START;
    for (let block = 0; block < blocks.count; block++) {
        const corners = [blocks.minXAt(block), blocks.minYAt(block), blocks.maxXAt(block), blocks.maxYAt(block)];
        for (const corner of corners) seed = Math.imul(seed ^ Math.round(corner * LAYOUT_STEPS_PER_UNIT), HASH_MIX_PRIME);
    }
    return seed >>> AS_UNSIGNED;
}

function faceShade(y: number, height: number, look: LookConfig): number {
    return WHOLE + look.wallFaceShadeFraction * (WHOLE - HALVES * y / (height - LAST_PIXEL_OFFSET));
}

function bevelledRgb(x: number, y: number, width: number, height: number, rgb: Color, look: LookConfig): Color {
    if (x === FIRST_PIXEL && y === FIRST_PIXEL) return scaledRgb(rgb, look.wallHighlightFactor);
    if (x === FIRST_PIXEL || y === FIRST_PIXEL) return scaledRgb(rgb, look.wallLightFactor);
    if (x === width - LAST_PIXEL_OFFSET || y === height - LAST_PIXEL_OFFSET) return scaledRgb(rgb, look.wallDarkFactor);
    return scaledRgb(rgb, faceShade(y, height, look));
}

function seamedRgb(along: number, rgb: Color, look: LookConfig): Color {
    const inBrick = wrapped(along, look.wallBrickUnits);
    if (inBrick === look.wallBrickUnits - LAST_PIXEL_OFFSET) return scaledRgb(rgb, look.wallSeamFactor);
    return inBrick === FIRST_PIXEL ? scaledRgb(rgb, look.wallBrickLightFactor) : rgb;
}

export function wallImage(width: number, height: number, rgb: Color, look: LookConfig): SpriteImage {
    const canvas = new PixelCanvas(width, height), bevelled = Math.min(width, height) >= BEVEL_MIN_PIXELS;
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const shade = bevelled ? bevelledRgb(x, y, width, height, rgb, look) : seamedRgb(width >= height ? x : y, rgb, look);
            canvas.paint(x, y, shade);
        }
    }
    return canvas.toImage();
}

function isGridLine(worldPixel: number, tileUnits: number): boolean {
    return wrapped(worldPixel + tileUnits / HALVES, tileUnits) === ON_LINE;
}

function tileRgb(worldX: number, worldY: number, seed: number, look: LookConfig): Color {
    const tile = look.floorTileUnits, tileX = Math.floor((worldX + tile / HALVES) / tile), tileY = Math.floor((worldY + tile / HALVES) / tile);
    return scaledRgb(look.floorRgb, WHOLE + (unitHash(tileX, tileY, seed) * HALVES - WHOLE) * look.floorTileVariation);
}

function drawCracks(canvas: PixelCanvas, leftUnits: number, topUnits: number, seed: number, blocks: ArenaBlocks, look: LookConfig): void {
    const random = new Random(seed), directions = CRACK_DIRECTIONS_X.length;
    for (let crack = 0; crack < look.floorCracks; crack++) {
        let x = random.indexBelow(canvas.width), y = random.indexBelow(canvas.height), direction = random.indexBelow(directions);
        const length = Math.round(random.between(look.floorCrackMinPixels, look.floorCrackMaxPixels));
        for (let step = 0; step < length; step++) {
            if (blocks.blockOverlapping(leftUnits + x + PIXEL_CENTRE_UNITS, topUnits + y + PIXEL_CENTRE_UNITS, PROBE_HALF_UNITS, PROBE_HALF_UNITS) === NO_BLOCK) canvas.paint(x, y, look.floorCrackRgb);
            if (random.next() < CRACK_TURN_CHANCE) direction = wrapped(direction + (random.next() < TURN_EITHER_WAY ? CRACK_TURN_STEPS : -CRACK_TURN_STEPS), directions);
            x += CRACK_DIRECTIONS_X[direction];
            y += CRACK_DIRECTIONS_Y[direction];
        }
    }
}

export function floorImage(width: number, height: number, leftUnits: number, topUnits: number, blocks: ArenaBlocks, look: LookConfig): SpriteImage {
    const canvas = new PixelCanvas(width, height), tile = look.floorTileUnits, seed = layoutSeedOf(blocks);
    for (let y = 0; y < height; y++) {
        const worldY = topUnits + y + PIXEL_CENTRE_UNITS;
        for (let x = 0; x < width; x++) {
            const worldX = leftUnits + x + PIXEL_CENTRE_UNITS;
            const grid = isGridLine(Math.floor(worldX), tile) || isGridLine(Math.floor(worldY), tile);
            canvas.paint(x, y, grid ? look.floorGridRgb : tileRgb(worldX, worldY, seed, look));
        }
    }
    drawCracks(canvas, leftUnits, topUnits, seed, blocks, look);
    for (let y = 0; y < height; y++) {
        const worldY = topUnits + y + PIXEL_CENTRE_UNITS;
        for (let x = 0; x < width; x++) {
            const worldX = leftUnits + x + PIXEL_CENTRE_UNITS;
            const shaded = blocks.blockOverlapping(worldX - SHADOW_OFFSET_UNITS, worldY - SHADOW_OFFSET_UNITS, PROBE_HALF_UNITS, PROBE_HALF_UNITS) !== NO_BLOCK
                && blocks.blockOverlapping(worldX, worldY, PROBE_HALF_UNITS, PROBE_HALF_UNITS) === NO_BLOCK;
            if (shaded) canvas.paint(x, y, look.floorShadowRgb);
        }
    }
    return canvas.toImage();
}

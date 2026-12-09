import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import type {LookConfig} from "../../generated/config";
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

function wrapped(value: number, period: number): number {
    return ((value % period) + period) % period;
}

function bevelledRgb(x: number, y: number, width: number, height: number, rgb: number, look: LookConfig): number {
    if (x === FIRST_PIXEL || y === FIRST_PIXEL) return scaledRgb(rgb, look.wallLightFactor);
    if (x === width - LAST_PIXEL_OFFSET || y === height - LAST_PIXEL_OFFSET) return scaledRgb(rgb, look.wallDarkFactor);
    return rgb;
}

function seamedRgb(along: number, rgb: number, look: LookConfig): number {
    return wrapped(along, look.wallBrickUnits) === look.wallBrickUnits - LAST_PIXEL_OFFSET ? scaledRgb(rgb, look.wallSeamFactor) : rgb;
}

export function wallImage(width: number, height: number, rgb: number, look: LookConfig): SpriteImage {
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

export function floorImage(width: number, height: number, leftUnits: number, topUnits: number, blocks: ArenaBlocks, look: LookConfig): SpriteImage {
    const canvas = new PixelCanvas(width, height), tile = look.floorTileUnits;
    for (let y = 0; y < height; y++) {
        const worldY = topUnits + y + PIXEL_CENTRE_UNITS;
        for (let x = 0; x < width; x++) {
            const worldX = leftUnits + x + PIXEL_CENTRE_UNITS;
            const shaded = blocks.blockOverlapping(worldX - SHADOW_OFFSET_UNITS, worldY - SHADOW_OFFSET_UNITS, PROBE_HALF_UNITS, PROBE_HALF_UNITS) !== NO_BLOCK
                && blocks.blockOverlapping(worldX, worldY, PROBE_HALF_UNITS, PROBE_HALF_UNITS) === NO_BLOCK;
            const grid = isGridLine(Math.floor(worldX), tile) || isGridLine(Math.floor(worldY), tile);
            canvas.paint(x, y, shaded ? look.floorShadowRgb : grid ? look.floorGridRgb : look.floorRgb);
        }
    }
    return canvas.toImage();
}

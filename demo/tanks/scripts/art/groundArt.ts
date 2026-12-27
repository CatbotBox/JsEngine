import type {Color} from "@jsengine/engine/rendering";
import {scaledRgb} from "../look/pixelCanvas";
import type {ArtCanvas} from "./artCanvas";
import type {ArtNoise} from "./artNoise";
import {GroundPattern} from "./arenaThemes";
import type {GroundLook} from "./arenaThemes";

const WHOLE = 1;
const NONE = 0;
const PATCH_THRESHOLD = 0.57;
const ODD_TILE_SHARE = 0.16;
const DARK_TILE_TONE = 0.92;
const LIGHT_TILE_TONE = 1.07;
const FLAGSTONE_ROW_SHARE = 0.6;
const STAGGER_KEY = 13;
const MARK_CELL_PIXELS = 7;
const MARK_KEY = 29;
const RIPPLE_WARP_UNITS = 4;
const RIPPLE_WARP_SCALE = 0.13;
const RIPPLE_GAP_SCALE = 0.3;
const RIPPLE_GAP_THRESHOLD = 0.52;

interface GroundShades {
    readonly base: Color;
    readonly patch: Color;
    readonly light: Color;
    readonly dark: Color;
    readonly seam: Color;
}

function wrapped(value: number, period: number): number {
    return value - Math.floor(value / period) * period;
}

function tileRgb(column: number, row: number, look: GroundLook, shades: GroundShades, noise: ArtNoise, tileColumns: number, tileRows: number, staggered: number): Color {
    const tileRow = Math.floor(row / tileRows), shifted = column + Math.round(staggered * noise.cell(tileRow, STAGGER_KEY) * tileColumns);
    if (wrapped(shifted, tileColumns) < WHOLE || wrapped(row, tileRows) < WHOLE) return shades.seam;
    const chance = noise.cell(Math.floor(shifted / tileColumns), tileRow);
    if (chance < ODD_TILE_SHARE) return shades.dark;
    return chance > WHOLE - ODD_TILE_SHARE * look.lightShare ? shades.light : shades.base;
}

function markRgb(column: number, row: number, look: GroundLook, shades: GroundShades, noise: ArtNoise, base: Color): Color {
    const cellColumn = Math.floor(column / MARK_CELL_PIXELS), cellRow = Math.floor(row / MARK_CELL_PIXELS), chance = noise.cell(cellColumn, cellRow);
    if (chance > look.markShare) return base;
    const inX = wrapped(column, MARK_CELL_PIXELS) - Math.floor(noise.cell(cellColumn + MARK_KEY, cellRow) * (MARK_CELL_PIXELS - 2)), inY = wrapped(row, MARK_CELL_PIXELS) - Math.floor(noise.cell(cellColumn, cellRow + MARK_KEY) * (MARK_CELL_PIXELS - 2));
    if (look.pattern === GroundPattern.Mud) return inY === NONE && inX >= NONE && inX < 3 ? shades.dark : base;
    if (inY === 1 && inX === 1) return shades.dark;
    return inY === NONE && (inX === NONE || inX === 2) || inY === 1 && inX === 1 ? shades.light : base;
}

function groundRgb(column: number, row: number, canvas: ArtCanvas, look: GroundLook, shades: GroundShades, noise: ArtNoise): Color {
    const ppu = canvas.pixelsPerUnit, x = canvas.xUnitsAt(column), y = canvas.yUnitsAt(row), base = noise.cloudy(x / look.patchUnits, y / look.patchUnits) > PATCH_THRESHOLD ? shades.patch : shades.base;
    const fromCentreX = column - canvas.width / 2, fromCentreY = row - canvas.height / 2, tilePixels = Math.round(look.tileUnits * ppu);
    switch (look.pattern) {
        case GroundPattern.Paving:
        case GroundPattern.Plates:
            return tileRgb(fromCentreX, fromCentreY, look, shades, noise, tilePixels, tilePixels, NONE);
        case GroundPattern.Flagstones:
            return tileRgb(fromCentreX, fromCentreY, look, shades, noise, tilePixels, Math.round(tilePixels * FLAGSTONE_ROW_SHARE), WHOLE);
        case GroundPattern.Ripples: {
            const warped = Math.floor(fromCentreY + noise.smooth(x * RIPPLE_WARP_SCALE, y * RIPPLE_WARP_SCALE) * RIPPLE_WARP_UNITS * ppu), isBroken = noise.smooth(x * RIPPLE_GAP_SCALE, y * RIPPLE_GAP_SCALE) < RIPPLE_GAP_THRESHOLD;
            return !isBroken && wrapped(warped, tilePixels) < WHOLE ? shades.dark : base;
        }
        case GroundPattern.Grass:
        case GroundPattern.Mud:
            return markRgb(column, row, look, shades, noise, base);
    }
}

export function paintGround(canvas: ArtCanvas, look: GroundLook, noise: ArtNoise, fromRow: number, toRow: number): void {
    const shades: GroundShades = {base: look.rgb, patch: look.patchRgb, seam: look.seamRgb, dark: scaledRgb(look.rgb, DARK_TILE_TONE), light: scaledRgb(look.rgb, LIGHT_TILE_TONE)};
    for (let row = fromRow; row < toRow; row++) {
        for (let column = 0; column < canvas.width; column++) canvas.blend(column, row, groundRgb(column, row, canvas, look, shades, noise), WHOLE, WHOLE);
    }
}

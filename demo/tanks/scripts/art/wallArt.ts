import type {ArtCanvas} from "./artCanvas";
import type {ArenaThemeLook, WallLook} from "./arenaThemes";
import {Color} from "@jsengine/engine/rendering";
import {scaledRgb} from "../look/pixelCanvas";

export interface WallRect {
    readonly x: number;
    readonly y: number;
    readonly halfX: number;
    readonly halfY: number;
    readonly border: boolean;
}

const WHOLE = 1;
const NONE = 0;
const FAR = 1e6;
const REACH_UNITS = 4;
const SHADOW_SLANT = 0.66;
const LIT_TONE = 1.2;
const SHADED_TONE = 0.76;
const OUTLINE_RGB = Color.hex("#15171b");

export class WallField {
    private readonly _distances: Float32Array;

    public constructor(private readonly _canvas: ArtCanvas, walls: readonly WallRect[]) {
        const canvas = _canvas, distances = this._distances = new Float32Array(canvas.width * canvas.height).fill(FAR);
        for (const wall of walls) {
            const firstColumn = canvas.columnAt(wall.x - wall.halfX - REACH_UNITS), lastColumn = canvas.columnAt(wall.x + wall.halfX + REACH_UNITS), lastRow = canvas.rowAt(wall.y + wall.halfY + REACH_UNITS);
            for (let row = canvas.rowAt(wall.y - wall.halfY - REACH_UNITS); row < lastRow; row++) {
                const outY = Math.abs(canvas.yUnitsAt(row) - wall.y) - wall.halfY;
                for (let column = firstColumn, at = row * canvas.width + firstColumn; column < lastColumn; column++, at++) {
                    const outX = Math.abs(canvas.xUnitsAt(column) - wall.x) - wall.halfX;
                    if (outX >= distances[at] || outY >= distances[at]) continue;
                    const distance = outX <= NONE || outY <= NONE ? Math.max(outX, outY) : Math.sqrt(outX * outX + outY * outY);
                    if (distance < distances[at]) distances[at] = distance;
                }
            }
        }
    }

    public at(column: number, row: number): number {
        const canvas = this._canvas;
        if (column < 0 || row < 0 || column >= canvas.width || row >= canvas.height) return FAR;
        return this._distances[row * canvas.width + column];
    }
}

export function shadeAroundWalls(canvas: ArtCanvas, field: WallField, look: ArenaThemeLook, fromRow: number, toRow: number): void {
    const steps = Math.max(WHOLE, Math.round(look.wall.heightUnits * canvas.pixelsPerUnit));
    for (let row = fromRow; row < toRow; row++) {
        for (let column = 0; column < canvas.width; column++) {
            if (field.at(column, row) <= NONE) continue;
            let isShaded = false;
            for (let step = 1; step <= steps && !isShaded; step++) isShaded = field.at(column - Math.round(step * SHADOW_SLANT), row - step) <= NONE;
            if (isShaded) canvas.light(column, row, WHOLE - look.shadowOpacity);
        }
    }
}

export function paintWallTops(canvas: ArtCanvas, field: WallField, look: WallLook, fromRow: number, toRow: number): void {
    const light = scaledRgb(look.rgb, LIT_TONE), dark = scaledRgb(look.rgb, SHADED_TONE);
    for (let row = fromRow; row < toRow; row++) {
        for (let column = 0; column < canvas.width; column++) {
            if (field.at(column, row) > NONE) continue;
            const isEdge = field.at(column - 1, row) > NONE || field.at(column + 1, row) > NONE || field.at(column, row - 1) > NONE || field.at(column, row + 1) > NONE;
            const isLit = field.at(column - 2, row) > NONE || field.at(column, row - 2) > NONE, isShaded = field.at(column + 2, row) > NONE || field.at(column, row + 2) > NONE;
            canvas.blend(column, row, isEdge ? OUTLINE_RGB : isLit ? light : isShaded ? dark : look.rgb, WHOLE, WHOLE);
        }
    }
}

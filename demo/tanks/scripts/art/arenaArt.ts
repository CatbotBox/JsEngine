import {Random} from "@jsengine/engine/math";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {ArtCanvas} from "./artCanvas";
import {ArtNoise} from "./artNoise";
import {paintParts, PLAIN_FRAME} from "./artParts";
import type {ArtPart} from "./artParts";
import {ARENA_THEMES} from "./arenaThemes";
import type {ArenaTheme} from "./arenaThemes";
import {paintGround} from "./groundArt";
import {GROUND_DRESSERS} from "./groundParts";
import {outsideParts} from "./outsideParts";
import {paintWallTops, shadeAroundWalls, WallField} from "./wallArt";
import type {WallRect} from "./wallArt";
import {WALL_DRESSERS} from "./wallParts";

const MARGIN_X_UNITS = 14;
const MARGIN_Y_UNITS = 6;

const OUTSIDE_LIGHTS = [0.5, 0.42, 0.32, 0.2, 0.1];
const OUTSIDE_STEP_UNITS = 2;
const WALL_UNITS = 1;
const GROUND_ROWS_PER_STEP = 24;
const SHADE_ROWS_PER_STEP = 56;
const PARTS_PER_STEP = 32;
const NONE = 0;

function shadeOutside(canvas: ArtCanvas, halfX: number, halfY: number, fromRow: number, toRow: number): void {
    const wallX = halfX + WALL_UNITS, wallY = halfY + WALL_UNITS;
    for (let row = fromRow; row < toRow; row++) {
        const y = Math.abs(canvas.yUnitsAt(row));
        for (let column = 0; column < canvas.width; column++) {
            const out = Math.max(Math.abs(canvas.xUnitsAt(column)) - wallX, y - wallY);
            if (out > NONE) canvas.light(column, row, OUTSIDE_LIGHTS[Math.floor(out / OUTSIDE_STEP_UNITS)] ?? NONE);
        }
    }
}

function* inBands(canvas: ArtCanvas, bandRows: number, paint: (fromRow: number, toRow: number) => void): ArenaSteps {
    for (let row = 0; row < canvas.height; row += bandRows) {
        paint(row, Math.min(canvas.height, row + bandRows));
        yield;
    }
}

function* inBatches(canvas: ArtCanvas, parts: readonly ArtPart[]): ArenaSteps {
    for (let part = 0; part < parts.length; part += PARTS_PER_STEP) {
        paintParts(canvas, parts.slice(part, part + PARTS_PER_STEP), PLAIN_FRAME);
        yield;
    }
}

export interface ArenaPlan {
    readonly theme: ArenaTheme;
    readonly widthUnits: number;
    readonly heightUnits: number;
    readonly walls: readonly WallRect[];
    readonly seed: number;
}

type ArenaSteps = Generator<void, void>;

export function* arenaDrawing({theme, widthUnits, heightUnits, walls, seed}: ArenaPlan, pixelsPerUnit: number): Generator<void, SpriteImage> {
    const look = ARENA_THEMES[theme], random = new Random(seed), noise = new ArtNoise(seed), area = {halfX: widthUnits / 2, halfY: heightUnits / 2};
    const canvas = new ArtCanvas(widthUnits + MARGIN_X_UNITS * 2, heightUnits + MARGIN_Y_UNITS * 2, pixelsPerUnit), field = new WallField(canvas, walls);
    yield;
    yield* inBands(canvas, GROUND_ROWS_PER_STEP, (from, to) => paintGround(canvas, look.ground, noise, from, to));
    yield* inBatches(canvas, GROUND_DRESSERS[theme](area, random));
    yield* inBands(canvas, SHADE_ROWS_PER_STEP, (from, to) => shadeAroundWalls(canvas, field, look, from, to));
    yield* inBatches(canvas, outsideParts(theme, area, MARGIN_X_UNITS, MARGIN_Y_UNITS, random));
    yield* inBands(canvas, SHADE_ROWS_PER_STEP, (from, to) => paintWallTops(canvas, field, look.wall, from, to));
    yield* inBatches(canvas, walls.flatMap(wall => WALL_DRESSERS[theme](wall, random)));
    yield* inBands(canvas, SHADE_ROWS_PER_STEP, (from, to) => shadeOutside(canvas, area.halfX, area.halfY, from, to));
    return canvas.toImage();
}

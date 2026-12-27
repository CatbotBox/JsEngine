import {ALPHA, MASKABLE_SAFE_DIAMETER_FRACTION, OPAQUE_ALPHA, RGBA_CHANNELS} from "./appIconDrawing";
import type {AppIconArt} from "./appIconDrawing";

export type Rgb = readonly [number, number, number];

export interface IconMotif {
    readonly rows: readonly string[];
    readonly colors: Readonly<Record<string, Rgb>>;
}

interface CellGrid {
    readonly sizePx: number;
    readonly cellPx: number;
    readonly motifStartPx: number;
}

export const EMPTY_CELL = ".";

const BACKGROUND_TOP: Rgb = [26, 34, 56];
const BACKGROUND_BOTTOM: Rgb = [11, 15, 28];
const CELL_GRID_LINE: Rgb = [36, 46, 74];
const MIN_CELL_PX_FOR_GAPS = 8;
const CELL_GAP_FRACTION = 0.1;
const MIN_CELL_PX_FOR_GRID_LINES = 8;
const CELL_PX_PER_GRID_LINE_PX = 24;
const RED = 0, GREEN = 1, BLUE = 2;
const HALF = 0.5;

function mix(from: Rgb, to: Rgb, amount: number): Rgb {
    const channel = (index: number): number => Math.round(from[index] + (to[index] - from[index]) * amount);
    return [channel(RED), channel(GREEN), channel(BLUE)];
}

function pxInCell(px: number, {cellPx, motifStartPx}: CellGrid): number {
    return ((px - motifStartPx) % cellPx + cellPx) % cellPx;
}

function motifColorAt(motif: IconMotif, x: number, y: number, grid: CellGrid): Rgb | undefined {
    const {cellPx, motifStartPx} = grid;
    const symbol = motif.rows[Math.floor((y - motifStartPx) / cellPx)]?.[Math.floor((x - motifStartPx) / cellPx)] ?? EMPTY_CELL;
    if (symbol === EMPTY_CELL) return undefined;
    const gapPx = cellPx >= MIN_CELL_PX_FOR_GAPS ? Math.max(1, Math.round(cellPx * CELL_GAP_FRACTION)) : 0;
    const firstLitPx = Math.floor(gapPx * HALF);
    const lastLitPx = cellPx - Math.ceil(gapPx * HALF);
    const isLit = (px: number): boolean => pxInCell(px, grid) >= firstLitPx && pxInCell(px, grid) < lastLitPx;
    return isLit(x) && isLit(y) ? motif.colors[symbol] : undefined;
}

function backgroundAt(x: number, y: number, grid: CellGrid): Rgb {
    const gradient = mix(BACKGROUND_TOP, BACKGROUND_BOTTOM, y / (grid.sizePx - 1));
    if (grid.cellPx < MIN_CELL_PX_FOR_GRID_LINES) return gradient;
    const lineWidthPx = Math.max(1, Math.floor(grid.cellPx / CELL_PX_PER_GRID_LINE_PX));
    const onGridLine = pxInCell(x, grid) < lineWidthPx || pxInCell(y, grid) < lineWidthPx;
    return onGridLine ? CELL_GRID_LINE : gradient;
}

function drawCells(motif: IconMotif, grid: CellGrid): Uint8Array {
    const {sizePx} = grid, rgba = new Uint8Array(sizePx * sizePx * RGBA_CHANNELS);
    for (let y = 0; y < sizePx; y++) {
        for (let x = 0; x < sizePx; x++) {
            const i = (y * sizePx + x) * RGBA_CHANNELS;
            rgba.set(motifColorAt(motif, x, y, grid) ?? backgroundAt(x, y, grid), i);
            rgba[i + ALPHA] = OPAQUE_ALPHA;
        }
    }
    return rgba;
}

function edgeToEdgeGrid(motif: IconMotif, sizePx: number): CellGrid {
    const cells = motif.rows.length;
    if (sizePx % cells !== 0) throw new Error(`icon sizes must be multiples of ${cells} px, got ${sizePx}`);
    return {sizePx, cellPx: sizePx / cells, motifStartPx: 0};
}

function furthestCellCorner(motif: IconMotif): number {
    const centre = motif.rows.length * HALF;
    const furthestFromCentre = (cell: number): number => Math.max(Math.abs(cell - centre), Math.abs(cell + 1 - centre));
    return Math.max(...motif.rows.flatMap((row, y) => [...row].map((symbol, x) => symbol === EMPTY_CELL ? 0 : Math.hypot(furthestFromCentre(x), furthestFromCentre(y)))));
}

function safeCircleGrid(motif: IconMotif, sizePx: number): CellGrid {
    const cellPx = Math.floor(sizePx * MASKABLE_SAFE_DIAMETER_FRACTION * HALF / furthestCellCorner(motif));
    return {sizePx, cellPx, motifStartPx: Math.round((sizePx - cellPx * motif.rows.length) * HALF)};
}

export function cellMotifIcon(motif: IconMotif): AppIconArt {
    return {
        icon: sizePx => drawCells(motif, edgeToEdgeGrid(motif, sizePx)),
        maskable: sizePx => drawCells(motif, safeCircleGrid(motif, sizePx)),
    };
}

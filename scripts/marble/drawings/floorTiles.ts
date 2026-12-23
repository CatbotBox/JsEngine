import {drawnPng} from "./picture";
import type {DrawingStyle, HexColor, Part} from "./picture";
import {box, disc, moved, polygon, stroke} from "./shapes";

const TILE = 16;
const TILES_ACROSS = 2;

interface TileColors {
    readonly face: HexColor;
    readonly lit: HexColor;
    readonly line: HexColor;
}

type TilePainter = (colors: TileColors, line: number) => readonly Part[];

interface TilePair {
    readonly light: TilePainter;
    readonly dark: TilePainter;
    readonly lightColors: TileColors;
    readonly darkColors: TileColors;
}

const LIGHT_GRAYS: TileColors = {face: "#e8e8e8", lit: "#f8f8f8", line: "#c0c0c0"};
const DARK_GRAYS: TileColors = {face: "#d0d0d0", lit: "#e0e0e0", line: "#aaaaaa"};
const LIGHT_ICE: TileColors = {face: "#80c8e8", lit: "#dcf4ff", line: "#66b4da"};
const DARK_ICE: TileColors = {face: "#78c2e4", lit: "#c4eafa", line: "#66b4da"};
const LIGHT_SAND: TileColors = {face: "#f2e6cf", lit: "#fff6e2", line: "#d2bf9c"};
const DARK_SAND: TileColors = {face: "#ecdfc6", lit: "#fff6e2", line: "#d2bf9c"};

const bevelled: TilePainter = ({face, lit, line: groove}, line) => [
    [box(0, 0, TILE, TILE), face],
    [box(0, 0, TILE, line), lit],
    [box(TILE - line, 0, line, TILE), lit],
    [box(0, TILE - line, TILE, line), groove],
    [box(0, 0, line, TILE), groove],
];

const RIVET_CENTRES = [[3, 3], [13, 3], [3, 13], [13, 13]] as const;
const riveted: TilePainter = (colors, line) => [
    ...bevelled(colors, line),
    ...RIVET_CENTRES.flatMap(([x, y]): Part[] => [[disc(x, y, 1), colors.line], [disc(x + line / 2, y - line / 2, 0.6), colors.lit]]),
];

const diamond: TilePainter = (colors, line) => [
    ...bevelled(colors, line),
    [polygon([8, 4], [12, 8], [8, 12], [4, 8]), colors.line],
    [polygon([8, 5.5], [10.5, 8], [8, 10.5], [5.5, 8]), colors.lit],
];

const chipped: TilePainter = (colors, line) => [
    ...bevelled(colors, line),
    [stroke(line, [10.5, 0.5], [9.5, 3.5], [11.5, 5.5]), colors.line],
    [stroke(line, [0.5, 11.5], [3.5, 10.5], [4.5, 12.5]), colors.line],
];

const glinting: TilePainter = ({face, lit, line: vein}, line) => [
    [box(0, 0, TILE, TILE), face],
    [stroke(1.4, [7.5, 6.5], [12.5, 1.5]), lit],
    [stroke(line, [10.5, 7.5], [13.5, 4.5]), lit],
    [stroke(line, [2.5, 10.5], [5.5, 13.5]), vein],
];

const streaked: TilePainter = ({face, lit, line: vein}, line) => [
    [box(0, 0, TILE, TILE), face],
    [stroke(line, [1.5, 12.5], [5.5, 8.5]), lit],
    [stroke(line, [10.5, 2.5], [12.5, 5.5]), vein],
];

const rippled: TilePainter = ({face, line: ripple}, line) => [
    [box(0, 0, TILE, TILE), face],
    [stroke(line, [1.5, 4.5], [4.5, 3.5], [7.5, 3.5], [10.5, 5.5]), ripple],
    [stroke(line, [6.5, 12.5], [9.5, 11.5], [12.5, 11.5], [14.5, 12.5]), ripple],
];

const dotted: TilePainter = ({face, line: ripple}, line) => [
    [box(0, 0, TILE, TILE), face],
    [stroke(line, [4.5, 9.5], [7.5, 8.5], [10.5, 8.5], [13.5, 10.5]), ripple],
    [disc(3.5, 3.5, line), ripple],
];

const GRAYS = {lightColors: LIGHT_GRAYS, darkColors: DARK_GRAYS};

export const FLOOR_TILES = {
    world1: {light: bevelled, dark: bevelled, ...GRAYS},
    world2: {light: riveted, dark: bevelled, ...GRAYS},
    world3: {light: bevelled, dark: diamond, ...GRAYS},
    world4: {light: bevelled, dark: chipped, ...GRAYS},
    ice: {light: glinting, dark: streaked, lightColors: LIGHT_ICE, darkColors: DARK_ICE},
    sand: {light: rippled, dark: dotted, lightColors: LIGHT_SAND, darkColors: DARK_SAND},
} satisfies Record<string, TilePair>;

function placed(parts: readonly Part[], column: number, row: number): readonly Part[] {
    return parts.map(([shape, color]): Part => [moved(shape, column * TILE, row * TILE), color]);
}

export function floorTilesPng({light, dark, lightColors, darkColors}: TilePair, style: DrawingStyle): Uint8Array {
    const lightTile = light(lightColors, style.tileLineUnits), darkTile = dark(darkColors, style.tileLineUnits), side = TILE * TILES_ACROSS;
    const parts = [...placed(lightTile, 0, 0), ...placed(lightTile, 1, 1), ...placed(darkTile, 1, 0), ...placed(darkTile, 0, 1)];
    return drawnPng({left: 0, top: 0, width: side, height: side}, style.tilePixels / TILE, style.samplesAcross, parts);
}

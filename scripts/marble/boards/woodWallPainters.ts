import {between, fall, rise} from "./layers";
import {hash, mix, tiledFractal, tiledNoise} from "./noise";
import {blended, shaded} from "./surfaceImage";
import type {Rgb, SurfacePainter} from "./surfaceImage";
import {blockAt, footShade, SIDE_HEIGHT_PER_LENGTH, TOP_WIDTH_PER_LENGTH} from "./wallBlocks";

const HALF = 0.5;

const WOOD = {
    boards: 2,
    wave: {cells: [4, 3], octaves: 2, seed: 201},
    waveReach: 0.12,
    grain: {cellsAlong: 8, octaves: 3, seed: 211},
    grainRange: [0.35, 0.85],
    grainBlend: 0.6,
    ring: {cellsAlong: 3, seed: 223},
    ringRange: [0.5, 0.9],
    ringBlend: 0.35,
    colors: {pale: [1, 0.86, 0.66], dark: [0.72, 0.46, 0.27]},
    boardTones: [0.93, 1.04],
    toneRow: 3,
    toneSeed: 227,
    joint: [0.0006, 0.0026],
} as const;

function wood(u: number, v: number, board: number, cellsAcross: number): Rgb {
    const {wave, grain, ring, colors} = WOOD;
    const wavedV = v + tiledFractal(u, v, wave.cells[0], wave.cells[1], wave.octaves, wave.seed + board) * WOOD.waveReach;
    const grained = rise(WOOD.grainRange, tiledFractal(u, wavedV, grain.cellsAlong, cellsAcross, grain.octaves, grain.seed + board));
    const ringed = rise(WOOD.ringRange, tiledNoise(u, wavedV, ring.cellsAlong, cellsAcross * HALF, ring.seed + board));
    const color = blended(colors.pale, colors.dark, grained * WOOD.grainBlend + ringed * WOOD.ringBlend);
    return shaded(color, between(WOOD.boardTones, hash(board, WOOD.toneRow, WOOD.toneSeed)));
}

const WOOD_TOP = {cellsAcross: 10, jointShade: 0.5, height: {joint: 0.8, pin: 0.4, socket: 0.2}} as const;
const PIN = {inset: 0.07, color: [1.05, 0.84, 0.42], brass: [0.0085, 0.0105], socket: [0.0105, 0.0135], socketShade: 0.6} as const;

export const woodTop: SurfacePainter = (u, v) => {
    const {index, x, edge} = blockAt(u, WOOD.boards, 0), joint = rise(WOOD.joint, edge), {height} = WOOD_TOP;
    const pinX = (Math.min(x, 1 - x) - PIN.inset) / WOOD.boards, fromPin = Math.hypot(pinX, (v - HALF) * TOP_WIDTH_PER_LENGTH);
    const brass = fall(PIN.brass, fromPin), socket = fall(PIN.socket, fromPin);
    const board = shaded(wood(u, v, index, WOOD_TOP.cellsAcross), mix(1, PIN.socketShade, socket));
    return {
        color: shaded(blended(board, PIN.color, brass), mix(WOOD_TOP.jointShade, 1, joint)),
        height: joint * height.joint + brass * height.pin - socket * height.socket,
    };
};

const WOOD_SIDE = {cellsAcross: 14, firstBoard: {upper: 5, lower: 9}, seam: [0, 0.035], seamShade: 0.55, jointShade: 0.6} as const;

export const woodSide: SurfacePainter = (u, v) => {
    const {index, edge} = blockAt(u, WOOD.boards, 0), {firstBoard} = WOOD_SIDE;
    const board = index + (v > HALF ? firstBoard.upper : firstBoard.lower);
    const seam = rise(WOOD_SIDE.seam, Math.abs(v - HALF)), joint = rise(WOOD.joint, edge);
    const shade = footShade(v) * mix(WOOD_SIDE.seamShade, 1, seam) * mix(WOOD_SIDE.jointShade, 1, joint);
    return {color: shaded(wood(u, v, board, WOOD_SIDE.cellsAcross), shade), height: seam * joint};
};

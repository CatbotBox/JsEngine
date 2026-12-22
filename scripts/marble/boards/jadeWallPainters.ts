import {between, fall, rise} from "./layers";
import {hash, mix, tiledFractal} from "./noise";
import {blended, shaded} from "./surfaceImage";
import type {Rgb, SurfacePainter} from "./surfaceImage";
import {blockAt, footShade, SIDE_HEIGHT_PER_LENGTH, TOP_WIDTH_PER_LENGTH} from "./wallBlocks";

const HALF = 0.5;

const JADE = {
    blocks: 4,
    color: [0.93, 1, 0.97],
    bend: {cells: 10, octaves: 4, seed: 251},
    bendShades: [0.86, 1.05],
    bendTurns: 3,
    vein: [0, 0.16],
    veinRow: 1,
    veinSeed: 257,
    veinColor: [1.1, 1.06, 1.08],
    veinBlend: 0.5,
    blockTones: [0.93, 1.03],
    toneRow: 7,
    toneSeed: 263,
    lineColor: [1.12, 0.86, 0.5],
    jointShade: 0.5,
    jointHeight: 0.8,
} as const;

function jade(u: number, v: number, block: number, heightPerLength: number): Rgb {
    const {cells, octaves, seed} = JADE.bend, rows = Math.max(1, Math.round(cells * heightPerLength));
    const bend = tiledFractal(u, v, cells, rows, octaves, seed + block);
    const halfTurns = bend * JADE.bendTurns + hash(block, JADE.veinRow, JADE.veinSeed);
    const vein = fall(JADE.vein, Math.abs(Math.sin(halfTurns * Math.PI)));
    const tone = between(JADE.bendShades, bend) * between(JADE.blockTones, hash(block, JADE.toneRow, JADE.toneSeed));
    return blended(shaded(JADE.color, tone), JADE.veinColor, vein * JADE.veinBlend);
}

const JADE_TOP = {joint: [0.0006, 0.0034], line: [0.03, 0.055], lineOffset: 0.24, lineBlend: 0.8, lineDepth: 0.25} as const;

export const jadeTop: SurfacePainter = (u, v) => {
    const {index, edge} = blockAt(u, JADE.blocks, 0), joint = rise(JADE_TOP.joint, edge);
    const line = fall(JADE_TOP.line, Math.abs(Math.abs(v - HALF) - JADE_TOP.lineOffset));
    const color = blended(jade(u, v, index, TOP_WIDTH_PER_LENGTH), JADE.lineColor, line * JADE_TOP.lineBlend);
    return {
        color: shaded(color, mix(JADE.jointShade, 1, joint)),
        height: joint * JADE.jointHeight - line * JADE_TOP.lineDepth,
    };
};

const JADE_SIDE = {
    course: [0, 0.05],
    joint: [0.0008, 0.0036],
    line: [0.02, 0.04],
    lineAt: 0.88,
    lineBlend: 0.7,
    firstBlock: {upper: 11, lower: 17},
} as const;

export const jadeSide: SurfacePainter = (u, v) => {
    const upper = v > HALF, {index, edge} = blockAt(u, JADE.blocks, upper ? 0 : HALF);
    const joint = rise(JADE_SIDE.joint, edge) * rise(JADE_SIDE.course, Math.abs(v - HALF));
    const line = fall(JADE_SIDE.line, Math.abs(v - JADE_SIDE.lineAt));
    const block = index + (upper ? JADE_SIDE.firstBlock.upper : JADE_SIDE.firstBlock.lower);
    const color = blended(jade(u, v, block, SIDE_HEIGHT_PER_LENGTH), JADE.lineColor, line * JADE_SIDE.lineBlend);
    return {color: shaded(color, footShade(v) * mix(JADE.jointShade, 1, joint)), height: joint * JADE.jointHeight};
};

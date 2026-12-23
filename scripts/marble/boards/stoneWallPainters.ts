import {between, fall, fractalAt, noiseAt, rise, wobbled} from "./layers";
import {hash, mix, tiledFractal} from "./noise";
import {blended, gray, shaded} from "./surfaceImage";
import type {Rgb, SurfacePainter} from "./surfaceImage";
import {blockAt, footShade, SIDE_HEIGHT_PER_LENGTH, TOP_WIDTH_PER_LENGTH} from "./wallBlocks";

const HALF = 0.5;

const SANDSTONE = {
    blocks: 5,
    wobbleReach: 0.004,
    rough: {cells: 48, octaves: 3, seed: 271},
    roughShades: [0.84, 1.06],
    stain: {cells: [8, 2], octaves: 3, seed: 277},
    stainBlend: 0.6,
    colors: {clean: [1.03, 0.99, 0.95], stained: [0.86, 0.74, 0.7]},
    blockTones: [0.9, 1.05],
    toneRow: 5,
    toneSeed: 281,
    jointShade: 0.42,
    jointHeight: 0.9,
} as const;

function sandstone(u: number, v: number, block: number, heightPerLength: number): Rgb {
    const {cells, octaves, seed} = SANDSTONE.rough, rows = Math.max(1, Math.round(cells * heightPerLength));
    const rough = tiledFractal(u, v, cells, rows, octaves, seed + block);
    const stain = fractalAt(SANDSTONE.stain, u, v) * SANDSTONE.stainBlend;
    const blockTone = between(SANDSTONE.blockTones, hash(block, SANDSTONE.toneRow, SANDSTONE.toneSeed));
    return shaded(blended(SANDSTONE.colors.clean, SANDSTONE.colors.stained, stain), between(SANDSTONE.roughShades, rough) * blockTone);
}

const STONE_TOP = {
    wobble: {cells: [40, 4], seed: 283},
    joint: [0.0008, 0.0046],
    channel: [0.05, 0.1],
    dash: [0.02, 0.026],
    cutShade: 0.72,
    cutDepth: 0.4,
} as const;

export const stoneTop: SurfacePainter = (u, v) => {
    const wobble = wobbled(u, noiseAt(STONE_TOP.wobble, u, v), SANDSTONE.wobbleReach);
    const {index, edge} = blockAt(wobble, SANDSTONE.blocks, 0), joint = rise(STONE_TOP.joint, edge);
    const cut = fall(STONE_TOP.channel, Math.abs(v - HALF)) * rise(STONE_TOP.dash, edge);
    const shade = mix(SANDSTONE.jointShade, 1, joint) * mix(1, STONE_TOP.cutShade, cut);
    return {
        color: shaded(sandstone(u, v, index, TOP_WIDTH_PER_LENGTH), shade),
        height: joint * SANDSTONE.jointHeight - cut * STONE_TOP.cutDepth,
    };
};

const STONE_SIDE = {
    wobble: {cells: [40, 8], seed: 293},
    courseLine: 0.55,
    course: [0, 0.06],
    joint: [0.001, 0.005],
    firstBlock: {upper: 11, lower: 17},
} as const;

export const stoneSide: SurfacePainter = (u, v) => {
    const upper = v > STONE_SIDE.courseLine, wobble = wobbled(u, noiseAt(STONE_SIDE.wobble, u, v), SANDSTONE.wobbleReach);
    const {index, edge} = blockAt(wobble, SANDSTONE.blocks, upper ? 0 : HALF);
    const joint = rise(STONE_SIDE.joint, edge) * rise(STONE_SIDE.course, Math.abs(v - STONE_SIDE.courseLine));
    const block = index + (upper ? STONE_SIDE.firstBlock.upper : STONE_SIDE.firstBlock.lower);
    return {
        color: shaded(sandstone(u, v, block, SIDE_HEIGHT_PER_LENGTH), footShade(v) * mix(SANDSTONE.jointShade, 1, joint)),
        height: joint * SANDSTONE.jointHeight,
    };
};

const SLAB = {
    courseLine: 0.62,
    course: [0, 0.05],
    courseShade: 0.6,
    fade: [0, 0.95],
    footShade: 0.3,
    rough: {cells: [32, 6], octaves: 3, seed: 307},
    roughShades: [0.86, 1.04],
    height: {course: 0.6, rough: 0.2},
} as const;

export const slabEdge: SurfacePainter = (u, v) => {
    const course = rise(SLAB.course, Math.abs(v - SLAB.courseLine)), rough = fractalAt(SLAB.rough, u, v);
    const shade = mix(SLAB.footShade, 1, rise(SLAB.fade, v)) * mix(SLAB.courseShade, 1, course);
    return {
        color: shaded(gray(between(SLAB.roughShades, rough)), shade),
        height: course * SLAB.height.course + rough * SLAB.height.rough,
    };
};

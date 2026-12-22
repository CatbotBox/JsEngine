import {between, fall, fractalAt, noiseAt, rise} from "./layers";
import type {Range} from "./layers";
import {mix} from "./noise";
import {blended, shaded} from "./surfaceImage";
import type {Rgb, SurfacePainter} from "./surfaceImage";
import {blockAt, footShade, SIDE_HEIGHT_PER_LENGTH, TOP_WIDTH_PER_LENGTH} from "./wallBlocks";

const HALF = 0.5;

const WALL_STEEL = {
    color: [0.97, 1, 1.03],
    coarseBrush: {cells: [12, 40], seed: 233},
    fineBrush: {cells: [30, 40], seed: 239},
    brushShades: [0.86, 1.03],
    stain: {cells: [6, 2], octaves: 3, seed: 241},
    stainShades: [0.93, 1.03],
    rivets: 8,
    rivetShine: 0.12,
} as const;

function rivetAt(range: Range, u: number, distanceV: number, heightPerLength: number): number {
    const {x} = blockAt(u, WALL_STEEL.rivets, 0);
    return fall(range, Math.hypot((x - HALF) / WALL_STEEL.rivets, distanceV * heightPerLength));
}

function brushedSteel(u: number, v: number): Rgb {
    const brush = noiseAt(WALL_STEEL.coarseBrush, u, v) * HALF + noiseAt(WALL_STEEL.fineBrush, u, v) * HALF;
    const stain = between(WALL_STEEL.stainShades, fractalAt(WALL_STEEL.stain, u, v));
    return shaded(WALL_STEEL.color, between(WALL_STEEL.brushShades, brush) * stain);
}

const STEEL_TOP = {
    panels: 2,
    joint: [0.0006, 0.0028],
    jointShade: 0.45,
    rivetRow: 0.3,
    rivet: [0.005, 0.0072],
    groove: [0.075, 0.11],
    grooveColor: [0.35, 0.62, 0.66],
    grooveBlend: 0.75,
    height: {joint: 0.8, rivet: 0.7, groove: 0.5},
} as const;

export const steelTop: SurfacePainter = (u, v) => {
    const {edge} = blockAt(u, STEEL_TOP.panels, 0), joint = rise(STEEL_TOP.joint, edge), off = Math.abs(v - HALF);
    const rivet = rivetAt(STEEL_TOP.rivet, u, off - STEEL_TOP.rivetRow, TOP_WIDTH_PER_LENGTH);
    const groove = fall(STEEL_TOP.groove, off), {height} = STEEL_TOP;
    const color = blended(brushedSteel(u, v), STEEL_TOP.grooveColor, groove * STEEL_TOP.grooveBlend);
    return {
        color: shaded(color, mix(STEEL_TOP.jointShade, 1, joint) * (1 + rivet * WALL_STEEL.rivetShine)),
        height: joint * height.joint + rivet * height.rivet - groove * height.groove,
    };
};

const STEEL_SIDE = {
    panels: 4,
    joint: [0.0008, 0.003],
    jointShade: 0.5,
    rivetRow: 0.33,
    rivet: [0.0055, 0.0078],
    panelInset: [0.01, 0.014],
    panelMargin: [0.17, 0.2],
    panelShade: 0.86,
    height: {joint: 0.7, rivet: 0.7, panel: 0.4},
} as const;

export const steelSide: SurfacePainter = (u, v) => {
    const {edge} = blockAt(u, STEEL_SIDE.panels, 0), joint = rise(STEEL_SIDE.joint, edge);
    const rivet = rivetAt(STEEL_SIDE.rivet, u, Math.abs(v - HALF) - STEEL_SIDE.rivetRow, SIDE_HEIGHT_PER_LENGTH);
    const panel = rise(STEEL_SIDE.panelInset, edge) * rise(STEEL_SIDE.panelMargin, Math.min(v, 1 - v)), {height} = STEEL_SIDE;
    const relief = mix(STEEL_SIDE.jointShade, 1, joint);
    const shade = footShade(v) * relief * mix(1, STEEL_SIDE.panelShade, panel) * (1 + rivet * WALL_STEEL.rivetShine);
    return {color: shaded(brushedSteel(u, v), shade), height: joint * height.joint + rivet * height.rivet - panel * height.panel};
};

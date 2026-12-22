import {fractalNoise, smoothstep} from "../noise";
import {Prop} from "../prop";
import {basalt, basaltColumn, lava} from "../props/citadel";
import {unitHash} from "../random";
import {box} from "../shapes";

const COLUMN_RADIUS = 1.25;
const COLUMN_STRIDE_X = COLUMN_RADIUS * 1.7321;
const COLUMN_STRIDE_Z = COLUMN_RADIUS * 2;
const COLUMN_HALF_Y = 5;
const FIELD_COLUMNS = 19;
const FIELD_ROWS = 13;
const TERRACE_STEP = 1.2;
const LAVA_GLOW = 0.75;
const FLOW_HALF_WIDTH = 1.8;
const LEFT_FLOW = {x: -12.8, sway: 2.6, frequency: 0.24, phase: 0.4};
const RIGHT_FLOW = {x: 13.4, sway: 2.4, frequency: 0.26, phase: 2.4};
const BRANCH = {leftZ: 7.2, rightZ: -5.4, sway: 1.2, frequency: 0.4};
const BRANCH_GLOW_X = [18, 22, 26];
const BANK = {reach: 5, rise: 3};
const HILLS = {frequency: 0.13, shift: 4, octaves: 2, rise: 4, from: 5, to: 14};
const SHORE_LIFT = 0.5;
const COLUMN_JITTER = 0.5;
const COLUMN_GAP_SHARE = 0.98;
const JITTER_ROW = 5;
const JITTER_LAYER = 9;
const BRANCH_BLOCK = 60;
const GLOW_SPACING = 4;
const GLOW_REACH = 16;

export const LAVA_Y = -9.4;

function swayAt(flow: typeof LEFT_FLOW, z: number): number {
    return flow.x + flow.sway * Math.sin(z * flow.frequency + flow.phase);
}

function branchSway(x: number): number {
    return BRANCH.sway * Math.sin(x * BRANCH.frequency);
}

function leftFlow(z: number): number {
    return swayAt(LEFT_FLOW, z);
}

function rightFlow(z: number): number {
    return swayAt(RIGHT_FLOW, z);
}

export function distanceToFlow(x: number, z: number): number {
    const leftBranch = Math.abs(z - BRANCH.leftZ - branchSway(x)) + (x > leftFlow(z) ? BRANCH_BLOCK : 0);
    const rightBranch = Math.abs(z - BRANCH.rightZ - branchSway(x)) + (x < rightFlow(z) ? BRANCH_BLOCK : 0);
    return Math.min(Math.abs(x - leftFlow(z)), Math.abs(x - rightFlow(z)), leftBranch, rightBranch);
}

export function lavaGlowPoints(): {x: number; z: number}[] {
    const steps = Array.from({length: 2 * GLOW_REACH / GLOW_SPACING + 1}, (_, index) => index * GLOW_SPACING - GLOW_REACH);
    return [
        ...steps.flatMap(z => [{x: leftFlow(z), z}, {x: rightFlow(z), z}]),
        ...BRANCH_GLOW_X.map(x => ({x: -x, z: BRANCH.leftZ + branchSway(-x)})),
        ...BRANCH_GLOW_X.map(x => ({x, z: BRANCH.rightZ + branchSway(x)})),
    ];
}

export function lavaField(): Prop[] {
    const cells = Array.from({length: 2 * FIELD_COLUMNS + 1}, (_, column) => column - FIELD_COLUMNS).flatMap(column =>
        Array.from({length: 2 * FIELD_ROWS + 1}, (_, row) => ({x: column * COLUMN_STRIDE_X, z: (row - FIELD_ROWS + (column & 1) / 2) * COLUMN_STRIDE_Z})));
    const columns = cells.filter(({x, z}) => distanceToFlow(x, z) > FLOW_HALF_WIDTH).map(({x, z}, index) => {
        const bank = distanceToFlow(x, z) - FLOW_HALF_WIDTH;
        const rise = smoothstep(0, BANK.reach, bank) * BANK.rise
            + fractalNoise(x * HILLS.frequency + HILLS.shift, 1, z * HILLS.frequency, HILLS.octaves) * HILLS.rise * smoothstep(HILLS.from, HILLS.to, Math.abs(x));
        const top = LAVA_Y + SHORE_LIFT + Math.round(rise / TERRACE_STEP) * TERRACE_STEP + unitHash(index, JITTER_ROW, JITTER_LAYER) * COLUMN_JITTER;
        return new Prop(basaltColumn(COLUMN_RADIUS * COLUMN_GAP_SHARE, COLUMN_HALF_Y), basalt(index), {x, y: top - COLUMN_HALF_Y, z});
    });
    return [new Prop(box(50, 0.2, 36, 0.05), lava(LAVA_GLOW, FLOW_HALF_WIDTH, distanceToFlow), {x: 0, y: LAVA_Y, z: 0}), ...columns];
}

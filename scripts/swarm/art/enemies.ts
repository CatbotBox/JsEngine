import type {Part} from "./painter";
import {bothSides, capsule, circle, ellipse, polygon, ring, turned, union, without} from "./shapes";

export interface CreatureArt {
    readonly name: string;
    readonly sizeUnits: number;
    readonly headings: number;
    readonly frames: number;
    partsAt(cycle: number): readonly Part[];
}

const FULL_TURN = Math.PI * 2;

function swing(cycle: number, amount: number): number {
    return Math.sin(cycle * FULL_TURN) * amount;
}

export const SWARMER: CreatureArt = {
    name: "swarmer", sizeUnits: 5, headings: 16, frames: 4,
    partsAt: cycle => [
        {shape: bothSides(turned(polygon([[0.5, 0.3], [0.1, 2], [-1.7, 2.1], [-0.9, 0.5]]), swing(cycle, 0.42), [0, 0.3])), rgb: 0xd0245f, bevelUnits: 0.4},
        {shape: ellipse(-0.1, 0, 1.6, 0.75), rgb: 0xff3f7f, bevelUnits: 0.7},
        {shape: bothSides(capsule([1.2, 0.35], [1.9, 0.6], 0.13)), rgb: 0xff9dbd, bevelUnits: 0.2},
        {shape: bothSides(circle(0.95, 0.32, 0.24)), rgb: 0xfff0a0, bevelUnits: 0.2, glows: true},
    ],
};

export const WEAVER: CreatureArt = {
    name: "weaver", sizeUnits: 6.5, headings: 16, frames: 4,
    partsAt: cycle => {
        const wave = (x: number): number => Math.sin(cycle * FULL_TURN + x * 1.7) * 0.4;
        return [
            {shape: union(...[-2.9, -2.45, -2, -1.5, -1].map((x, i) => circle(x, wave(x), 0.2 + i * 0.06))), rgb: 0x18a860, bevelUnits: 0.3},
            {shape: bothSides(turned(polygon([[1.5, 0.2], [0.9, 1.3], [-0.9, 2.5], [-0.5, 1.4], [-1.3, 0.4]]), swing(cycle, 0.14))), rgb: 0x20c070, bevelUnits: 0.5},
            {shape: ellipse(0.35, 0, 1.5, 0.7), rgb: 0x40ff90, bevelUnits: 0.65},
            {shape: bothSides(circle(0.2, 1.05, 0.2)), rgb: 0xe0ff70, bevelUnits: 0.2, glows: true},
            {shape: bothSides(circle(1.25, 0.33, 0.22)), rgb: 0xf4fff0, bevelUnits: 0.2, glows: true},
        ];
    },
};

export const DASHER: CreatureArt = {
    name: "dasher", sizeUnits: 6.5, headings: 16, frames: 2,
    partsAt: cycle => [
        {shape: bothSides(polygon([[-0.2, 0.3], [0.7, 1.9], [-2.3, 1.6], [-1.2, 0.4]])), rgb: 0x7a2cc0, bevelUnits: 0.4},
        {shape: bothSides(capsule([-0.2, 1.4], [1.7, 1.25], 0.17)), rgb: 0xe6b8ff, bevelUnits: 0.2},
        {shape: polygon([[2.7, 0], [0.4, 0.8], [-1.7, 0.6], [-1.2, 0], [-1.7, -0.6], [0.4, -0.8]]), rgb: 0xc050ff, bevelUnits: 0.6},
        {shape: ellipse(0.7, 0, 0.6, 0.27), rgb: 0xffffff, bevelUnits: 0.2, glows: true},
        {shape: ellipse(-1.6 - cycle * 0.5, 0, 0.45 + cycle * 0.3, 0.3), rgb: 0xff90ff, bevelUnits: 0.2, glows: true},
    ],
};

export const BRUTE: CreatureArt = {
    name: "brute", sizeUnits: 7, headings: 16, frames: 4,
    partsAt: cycle => [
        {shape: bothSides(union(...[-1.3, 0, 1.2].map((x, i) => turned(capsule([x, 1.4], [x + 0.3, 2.7], 0.27), swing(cycle + i / 3, 0.2), [x, 1.4])))), rgb: 0xa04808, bevelUnits: 0.25},
        {shape: ellipse(-0.25, 0, 2.35, 2.05), rgb: 0xff9020, bevelUnits: 1.6},
        {shape: without(ellipse(-0.25, 0, 2.05, 1.75), union(capsule([-3, 0], [1, 0], 0.13), bothSides(capsule([-0.6, 0], [-0.9, 2.2], 0.12)))), rgb: 0xffa838, bevelUnits: 1.5},
        {shape: ellipse(1.75, 0, 0.85, 1.1), rgb: 0xc85c10, bevelUnits: 0.6},
        {shape: bothSides(capsule([2.2, 0.7], [2.95, 0.32], 0.2)), rgb: 0xffe8b0, bevelUnits: 0.2},
        {shape: bothSides(circle(1.9, 0.5, 0.24)), rgb: 0xffff70, bevelUnits: 0.2, glows: true},
    ],
};

export const SPLITTER: CreatureArt = {
    name: "splitter", sizeUnits: 6, headings: 1, frames: 6,
    partsAt: cycle => {
        const lobes = [0, 1, 2].map(i => (cycle / 3 + i / 3) * FULL_TURN), reach = 1.02 + swing(cycle, 0.12);
        return [
            {shape: union(circle(0, 0, 1.1), ...lobes.map(angle => circle(Math.cos(angle) * reach, Math.sin(angle) * reach, 1.15))), rgb: 0xd8d830, bevelUnits: 0.8},
            ...lobes.map(angle => ({shape: circle(Math.cos(angle) * reach, Math.sin(angle) * reach, 0.66), rgb: 0xff3f7f, bevelUnits: 0.6})),
            ...lobes.map(angle => ({shape: circle(Math.cos(angle) * reach, Math.sin(angle) * reach, 0.22), rgb: 0xfff0a0, bevelUnits: 0.2, glows: true})),
        ];
    },
};

export const SPITTER: CreatureArt = {
    name: "spitter", sizeUnits: 7, headings: 16, frames: 4,
    partsAt: cycle => [
        {shape: bothSides(union(...[0, 1, 2].map(i => turned(capsule([-0.9, 0.5 + i * 0.4], [-2.8, 0.6 + i * 0.75], 0.2), swing(cycle + i / 4, 0.16), [-0.9, 0.5])))), rgb: 0x2848b8, bevelUnits: 0.25},
        {shape: ellipse(-0.1, 0, 1.6, 2.1), rgb: 0x4a7cff, bevelUnits: 1.3},
        {shape: bothSides(ellipse(-0.3, 1.25, 0.55, 0.4)), rgb: 0x8fb4ff, bevelUnits: 0.4},
        {shape: capsule([1, 0], [2.3, 0], 0.55), rgb: 0x3058d0, bevelUnits: 0.45},
        {shape: ellipse(2.55, 0, 0.3, 0.36 + swing(cycle, 0.08)), rgb: 0xff70e0, bevelUnits: 0.2, glows: true},
        {shape: circle(0.3, 0, 0.62), rgb: 0xffffff, bevelUnits: 0.6},
        {shape: circle(0.5, 0, 0.27), rgb: 0x101840, bevelUnits: 0.4},
    ],
};

export const ARMOURED: CreatureArt = {
    name: "armoured", sizeUnits: 7, headings: 16, frames: 2,
    partsAt: cycle => [
        {shape: bothSides(polygon([[1.5, 1.4], [1.1, 2.4], [-1.9, 2.4], [-2.3, 1.4]])), rgb: 0x5c6068, bevelUnits: 0.35},
        {shape: bothSides(union(...[-1.6, -0.6, 0.4].map(x => capsule([x + cycle * 0.5, 1.8], [x + cycle * 0.5, 2.3], 0.13)))), rgb: 0x9aa0ac, bevelUnits: 0.2},
        {shape: polygon([[2.5, 0.8], [1.7, 1.75], [-1.9, 1.75], [-2.4, 1], [-2.4, -1], [-1.9, -1.75], [1.7, -1.75], [2.5, -0.8]]), rgb: 0xb4b8c0, bevelUnits: 0.5},
        {shape: polygon([[1.3, 0.6], [0.7, 1.15], [-1.2, 1.15], [-1.5, 0.6], [-1.5, -0.6], [-1.2, -1.15], [0.7, -1.15], [1.3, -0.6]]), rgb: 0x787e8a, bevelUnits: 0.35},
        {shape: without(ring(-0.2, 0, 0.55, 0.16), circle(9, 9, 1)), rgb: 0xd8dce4, bevelUnits: 0.15},
        {shape: capsule([1.95, -0.75], [1.95, 0.75], 0.17), rgb: 0xff5040, bevelUnits: 0.2, glows: true},
    ],
};

export const ENEMIES: readonly CreatureArt[] = [SWARMER, WEAVER, DASHER, BRUTE, SPLITTER, SPITTER, ARMOURED];

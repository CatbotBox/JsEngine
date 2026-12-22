import type {Part} from "./painter";
import {bothSides, capsule, circle, ellipse, polygon, turned, union} from "./shapes";

export interface CreatureArt {
    readonly name: string;
    readonly sizeUnits: number;
    readonly headings: number;
    readonly frames: number;
    readonly outlineRgb: number;
    partsAt(cycle: number): readonly Part[];
}

const FULL_TURN = Math.PI * 2;

function swing(cycle: number, amount: number): number {
    return Math.sin(cycle * FULL_TURN) * amount;
}

const SWARMER: CreatureArt = {
    name: "swarmer", sizeUnits: 6, headings: 16, frames: 4, outlineRgb: 0x34081e,
    partsAt: cycle => [
        {shape: bothSides(turned(polygon([[0.9, 0.2], [0.2, 2.2], [-1.6, 2.4], [-0.9, 0.3]]), swing(cycle, 0.4), [0, 0.3])), tones: [0x8c1040, 0xc82058], bevelUnits: 0.6},
        {shape: ellipse(0, 0, 1.9, 0.85), tones: [0xb0184e, 0xff3f7f, 0xff8fb4]},
        {shape: circle(1.45, 0, 0.5), tones: [0xfff0a0]},
    ],
};

const WEAVER: CreatureArt = {
    name: "weaver", sizeUnits: 7, headings: 16, frames: 4, outlineRgb: 0x06301e,
    partsAt: cycle => [
        {shape: capsule([-1, 0], [-2.8, swing(cycle, 0.7)], 0.3), tones: [0x109050]},
        {shape: bothSides(turned(polygon([[1.7, 0.2], [0.9, 1.5], [-1.1, 2.9], [-0.7, 1.4], [-1.4, 0.3]]), swing(cycle, 0.14))), tones: [0x109050, 0x20c070]},
        {shape: ellipse(0.4, 0, 1.6, 0.75), tones: [0x20c070, 0x60ffa0]},
        {shape: bothSides(circle(1.3, 0.5, 0.36)), tones: [0xf4ffd0]},
    ],
};

const DASHER: CreatureArt = {
    name: "dasher", sizeUnits: 7, headings: 16, frames: 2, outlineRgb: 0x260840,
    partsAt: cycle => [
        {shape: ellipse(-2 - cycle * 0.6, 0, 0.7, 0.45), tones: [0xff90ff]},
        {shape: bothSides(polygon([[1.9, 1.1], [0.3, 1.9], [-2.4, 1.9], [-1, 0.4], [0.4, 1]])), tones: [0x5c1c98, 0x8c34d0], bevelUnits: 0.5},
        {shape: polygon([[2.9, 0], [0.3, 0.95], [-1.7, 0.75], [-1.7, -0.75], [0.3, -0.95]]), tones: [0x7a2cc0, 0xc050ff, 0xe6b0ff]},
        {shape: ellipse(0.8, 0, 0.6, 0.4), tones: [0xffffff]},
    ],
};

const BRUTE: CreatureArt = {
    name: "brute", sizeUnits: 8, headings: 16, frames: 4, outlineRgb: 0x381402,
    partsAt: cycle => [
        {shape: bothSides(union(...[-1.6, 0, 1.6].map((x, i) => turned(capsule([x, 1.4], [x + 0.3, 2.9], 0.32), swing(cycle + i / 2, 0.22), [x, 1.4])))), tones: [0xa04808]},
        {shape: bothSides(capsule([1.9, 0.9], [2.9, 0.5], 0.3)), tones: [0xffe8b0]},
        {shape: ellipse(0, 0, 2.4, 2.1), tones: [0xc86010, 0xff9020, 0xffc058], bevelUnits: 2},
        {shape: capsule([-2.2, 0], [0.3, 0], 0.22), tones: [0xa04808]},
        {shape: bothSides(circle(1.6, 0.75, 0.38)), tones: [0xffff90]},
    ],
};

const SPLITTER: CreatureArt = {
    name: "splitter", sizeUnits: 6.5, headings: 1, frames: 6, outlineRgb: 0x2c2c04,
    partsAt: cycle => {
        const lobes = [0, 1, 2].map(i => (cycle / 3 + i / 3) * FULL_TURN), reach = 1.25;
        return [
            {shape: union(circle(0, 0, 1), ...lobes.map(angle => circle(Math.cos(angle) * reach, Math.sin(angle) * reach, 1.25))), tones: [0x90941c, 0xe0e040], bevelUnits: 0.9},
            ...lobes.map((angle): Part => ({shape: circle(Math.cos(angle) * reach, Math.sin(angle) * reach, 0.6), tones: [0xff3f7f]})),
        ];
    },
};

const SPITTER: CreatureArt = {
    name: "spitter", sizeUnits: 8, headings: 16, frames: 4, outlineRgb: 0x0a1440,
    partsAt: cycle => [
        {shape: bothSides(union(...[0, 1].map(i => turned(capsule([-0.9, 0.5 + i * 0.9], [-3, 0.7 + i * 1.5], 0.3), swing(cycle + i / 3, 0.18), [-0.9, 0.5])))), tones: [0x2848b8]},
        {shape: capsule([1, 0], [2.4, 0], 0.65), tones: [0x2848b8, 0x4a7cff]},
        {shape: circle(2.8, 0, 0.55), tones: [0xff70e0]},
        {shape: ellipse(-0.2, 0, 1.7, 2.2), tones: [0x2848b8, 0x4a7cff, 0x9cc0ff], bevelUnits: 1.6},
        {shape: circle(0.35, 0, 0.8), tones: [0xffffff]},
        {shape: circle(0.65, 0, 0.36), tones: [0x0a1440]},
    ],
};

const ARMOURED: CreatureArt = {
    name: "armoured", sizeUnits: 8, headings: 16, frames: 2, outlineRgb: 0x14161e,
    partsAt: cycle => [
        {shape: bothSides(union(...[-1.9, -0.4, 1.1].map(x => capsule([x + cycle, 2.1], [x + cycle, 2.6], 0.36)))), tones: [0x5c6470]},
        {shape: polygon([[2.7, 0.9], [1.8, 1.95], [-2, 1.95], [-2.6, 1.1], [-2.6, -1.1], [-2, -1.95], [1.8, -1.95], [2.7, -0.9]]), tones: [0x5c6470, 0xa8b0bc, 0xe4e8f0], bevelUnits: 0.9},
        {shape: circle(-0.4, 0, 0.95), tones: [0x5c6470]},
        {shape: circle(-0.4, 0, 0.45), tones: [0xe4e8f0]},
        {shape: capsule([1.8, -0.8], [1.8, 0.8], 0.28), tones: [0xff5040]},
    ],
};

export const ENEMIES: readonly CreatureArt[] = [SWARMER, WEAVER, DASHER, BRUTE, SPLITTER, SPITTER, ARMOURED];

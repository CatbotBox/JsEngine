import type {CreatureArt} from "./enemies";
import {bothSides, capsule, circle, ellipse, polygon, ring, turned, union} from "./shapes";

const FULL_TURN = Math.PI * 2;
const BOSS_HEADINGS = 16;

const HIVE_QUEEN: CreatureArt = {
    name: "hiveQueen", sizeUnits: 19, headings: BOSS_HEADINGS, frames: 4, outlineRgb: 0x240838,
    partsAt: cycle => {
        const flap = Math.sin(cycle * FULL_TURN), glow = 0.2 * Math.cos(cycle * FULL_TURN);
        return [
            {shape: bothSides(turned(ellipse(-0.6, 5, 1.8, 3.6), 0.35 + flap * 0.14, [0, 1.5])), tones: [0x6428a0]},
            {shape: bothSides(turned(ellipse(1.3, 4.9, 1.9, 3.6), -0.4 - flap * 0.14, [0, 1.5])), tones: [0x6428a0, 0xa040d8], bevelUnits: 0.8},
            {shape: bothSides(turned(capsule([1.3, 2], [1.3, 7.2], 0.26), -0.4 - flap * 0.14, [0, 1.5])), tones: [0xf0a8ff]},
            {shape: bothSides(capsule([4, 0.9], [5.9, 0.9], 0.3)), tones: [0x6428a0]},
            {shape: union(ellipse(-3.2, 0, 3.4, 2.8), ellipse(0.4, 0, 2.6, 2.6)), tones: [0x6428a0, 0xa040d8, 0xf0a8ff], bevelUnits: 2.2},
            {shape: union(...[-5.1, -3.7, -2.3].map((x, i) => capsule([x, -1 - i * 0.4], [x, 1 + i * 0.4], 0.35))), tones: [0xffb030]},
            {shape: ellipse(3.2, 0, 1.6, 1.8), tones: [0xa040d8, 0xf0a8ff], bevelUnits: 1.2},
            {shape: circle(0.2, 0, 1.7), tones: [0xffb030]},
            {shape: circle(0.2, 0, 1.2), tones: [0xff4080]},
            {shape: circle(0.2, 0, 0.6 + glow), tones: [0xffffff]},
            {shape: bothSides(circle(3.9, 0.95, 0.5)), tones: [0xffffff]},
        ];
    },
};

const JUGGERNAUT: CreatureArt = {
    name: "juggernaut", sizeUnits: 16, headings: BOSS_HEADINGS, frames: 2, outlineRgb: 0x10142a,
    partsAt: cycle => [
        {shape: bothSides(polygon([[4.2, 3.4], [3.3, 5.6], [-4.2, 5.6], [-5, 4], [-4.6, 3]])), tones: [0x505874]},
        {shape: bothSides(union(...[-3.8, -1.8, 0.2, 2.2].map(x => capsule([x + cycle * 2, 4.3], [x + cycle * 2, 5.1], 0.35)))), tones: [0x98a2bc]},
        {shape: bothSides(ellipse(-5.5 - cycle, 1.8, 1, 0.9)), tones: [0xffa040]},
        {shape: polygon([[5.4, 1.2], [4.6, 3], [2.9, 4.1], [-3.5, 4.1], [-4.9, 2.8], [-4.9, -2.8], [-3.5, -4.1], [2.9, -4.1], [4.6, -3], [5.4, -1.2]]), tones: [0x505874, 0x98a2bc, 0xe4ecff], bevelUnits: 1.6},
        {shape: polygon([[7, 0], [5, 3], [4, 2.6], [5, 0], [4, -2.6], [5, -3]]), tones: [0xe4ecff]},
        {shape: circle(-0.7, 0, 2.2), tones: [0x505874]},
        {shape: ring(-0.7, 0, 1.4, 0.3), tones: [0xff7030]},
        {shape: circle(-0.7, 0, 0.7), tones: [0xffe080]},
        {shape: bothSides(capsule([3.4, 0.9], [2.9, 2.2], 0.36)), tones: [0xff3030]},
    ],
};

const TWIN_LANCER: CreatureArt = {
    name: "twinLancer", sizeUnits: 14, headings: BOSS_HEADINGS, frames: 2, outlineRgb: 0x062a38,
    partsAt: cycle => [
        {shape: bothSides(ellipse(-3.6 - cycle, 0.75, 0.9, 0.5)), tones: [0xffffff]},
        {shape: bothSides(polygon([[1.2, 0.7], [-1.6, 5.2], [-4, 5.5], [-2.7, 0.7]])), tones: [0x1860c8, 0x3890ff], bevelUnits: 0.8},
        {shape: bothSides(capsule([-3.5, 5.2], [0.4, 4.8], 0.3)), tones: [0xffffff]},
        {shape: bothSides(polygon([[2.4, 0.5], [-0.2, 3.5], [-1.6, 3.7], [-1, 0.5]])), tones: [0x208870]},
        {shape: polygon([[3.6, 0.9], [0, 1.45], [-3.1, 1.2], [-3.1, -1.2], [0, -1.45], [3.6, -0.9]]), tones: [0x208870, 0x40d8a8], bevelUnits: 1.2},
        {shape: polygon([[6.4, 0], [3.2, 0.8], [1.6, 0.4], [1.6, -0.4], [3.2, -0.8]]), tones: [0xffffff]},
        {shape: ellipse(0, 0, 1, 0.55), tones: [0xff60d0]},
    ],
};

export const BOSSES: readonly CreatureArt[] = [HIVE_QUEEN, JUGGERNAUT, TWIN_LANCER];

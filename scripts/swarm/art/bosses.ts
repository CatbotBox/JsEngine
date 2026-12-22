import type {CreatureArt} from "./enemies";
import {bothSides, capsule, circle, ellipse, polygon, ring, turned, union, without} from "./shapes";

const FULL_TURN = Math.PI * 2;
const BOSS_HEADINGS = 16;

export const HIVE_QUEEN: CreatureArt = {
    name: "hiveQueen", sizeUnits: 18, headings: BOSS_HEADINGS, frames: 4,
    partsAt: cycle => {
        const flap = Math.sin(cycle * FULL_TURN), glow = 0.12 * Math.cos(cycle * FULL_TURN);
        return [
            {shape: bothSides(turned(ellipse(-0.6, 5, 1.7, 3.5), 0.35 + flap * 0.14, [0, 1.5])), rgb: 0x6a34a0, bevelUnits: 0.7},
            {shape: bothSides(turned(ellipse(1.3, 4.9, 1.8, 3.4), -0.4 - flap * 0.14, [0, 1.5])), rgb: 0x9040d0, bevelUnits: 0.7},
            {shape: bothSides(turned(union(capsule([1.3, 2], [1.3, 7.6], 0.13), capsule([1.3, 4], [2.3, 7], 0.11), capsule([1.3, 4], [0.3, 7], 0.11)), -0.4 - flap * 0.14, [0, 1.5])), rgb: 0xe0a0ff, bevelUnits: 0.15},
            {shape: bothSides(union(...[0, 1, 2].map(i => turned(capsule([0.8 - i, 2], [2 - i * 2.4, 4.1], 0.22), flap * 0.07 * (i - 1))))), rgb: 0x501c78, bevelUnits: 0.2},
            {shape: union(ellipse(-3.2, 0, 3.3, 2.7), ellipse(0.4, 0, 2.5, 2.5)), rgb: 0xb040e0, bevelUnits: 1.7},
            {shape: union(...[-5, -3.7, -2.3].map((x, i) => without(ellipse(x, 0, 0.42, 1.5 + i * 0.4), circle(20, 20, 1)))), rgb: 0xffb030, bevelUnits: 0.4},
            {shape: union(ellipse(3, 0, 1.6, 1.7), bothSides(capsule([4, 0.9], [5.7, 0.55], 0.28))), rgb: 0xd868ff, bevelUnits: 0.9},
            {shape: polygon([[2.9, 0.9], [2.2, 1.7], [2.7, 0.6], [1.9, 0], [2.7, -0.6], [2.2, -1.7], [2.9, -0.9], [3.2, 0]]), rgb: 0xffd860, bevelUnits: 0.25},
            {shape: circle(0.2, 0, 1.55), rgb: 0xff8030, bevelUnits: 0.6},
            {shape: circle(0.2, 0, 1.1 + glow), rgb: 0xff4080, bevelUnits: 0.7},
            {shape: circle(0.35, 0, 0.5 + glow), rgb: 0xffe0f0, bevelUnits: 0.3, glows: true},
            {shape: bothSides(ellipse(3.8, 0.85, 0.45, 0.35)), rgb: 0xffff90, bevelUnits: 0.3, glows: true},
        ];
    },
};

export const JUGGERNAUT: CreatureArt = {
    name: "juggernaut", sizeUnits: 15, headings: BOSS_HEADINGS, frames: 2,
    partsAt: cycle => [
        {shape: bothSides(polygon([[4.2, 3.4], [3.3, 5.4], [-4.2, 5.4], [-5, 4], [-4.6, 3]])), rgb: 0x505874, bevelUnits: 0.6},
        {shape: bothSides(union(...[-3.8, -2.4, -1, 0.4, 1.8].map(x => capsule([x + cycle * 1.4, 4.2], [x + cycle * 1.4, 5.2], 0.24)))), rgb: 0x8890a8, bevelUnits: 0.3},
        {shape: bothSides(ellipse(-5.3 - cycle * 0.5, 1.7, 0.9, 0.8)), rgb: 0xffa040, bevelUnits: 0.3, glows: true},
        {shape: polygon([[5.4, 1.2], [4.6, 3], [2.9, 4.1], [-3.5, 4.1], [-4.9, 2.8], [-4.9, -2.8], [-3.5, -4.1], [2.9, -4.1], [4.6, -3], [5.4, -1.2]]), rgb: 0x8890a8, bevelUnits: 1},
        {shape: polygon([[6.8, 0], [5, 2.8], [4.1, 2.5], [5, 0], [4.1, -2.5], [5, -2.8]]), rgb: 0xe0e8ff, bevelUnits: 0.5},
        {shape: polygon([[2.7, 1.5], [1.5, 2.9], [-2.6, 2.9], [-3.6, 1.8], [-3.6, -1.8], [-2.6, -2.9], [1.5, -2.9], [2.7, -1.5]]), rgb: 0xc8d0e8, bevelUnits: 0.6},
        {shape: bothSides(union(circle(1.2, 2.2, 0.25), circle(-2.2, 2.2, 0.25))), rgb: 0x606880, bevelUnits: 0.3},
        {shape: circle(-0.7, 0, 1.75), rgb: 0x505874, bevelUnits: 0.4},
        {shape: ring(-0.7, 0, 1.15, 0.2), rgb: 0xff7030, bevelUnits: 0.2, glows: true},
        {shape: circle(-0.7, 0, 0.6), rgb: 0xffd070, bevelUnits: 0.3, glows: true},
        {shape: bothSides(capsule([3.6, 0.8], [3.1, 2], 0.3)), rgb: 0xff3030, bevelUnits: 0.3, glows: true},
    ],
};

export const TWIN_LANCER: CreatureArt = {
    name: "twinLancer", sizeUnits: 13, headings: BOSS_HEADINGS, frames: 2,
    partsAt: cycle => [
        {shape: bothSides(polygon([[1.2, 0.7], [-1.6, 5], [-3.9, 5.3], [-2.7, 0.7]])), rgb: 0x2080ff, bevelUnits: 0.5},
        {shape: bothSides(polygon([[2.4, 0.5], [-0.2, 3.4], [-1.5, 3.6], [-1, 0.5]])), rgb: 0x40d0a0, bevelUnits: 0.5},
        {shape: bothSides(capsule([-3.4, 5.05], [0.4, 4.6], 0.2)), rgb: 0xd8fff4, bevelUnits: 0.2},
        {shape: bothSides(ellipse(-3.3 - cycle * 0.5, 0.65, 0.8, 0.38)), rgb: 0x90f8ff, bevelUnits: 0.3, glows: true},
        {shape: polygon([[3.6, 0.7], [0, 1.25], [-3.1, 1], [-3.1, -1], [0, -1.25], [3.6, -0.7]]), rgb: 0x40d0a0, bevelUnits: 0.9},
        {shape: polygon([[6.2, 0], [3.2, 0.6], [1.6, 0.35], [1.6, -0.35], [3.2, -0.6]]), rgb: 0xffffff, bevelUnits: 0.4},
        {shape: capsule([-2.5, 0], [-0.4, 0], 0.27), rgb: 0xd8fff4, bevelUnits: 0.3},
        {shape: ellipse(0.8, 0, 0.8, 0.45), rgb: 0xff60d0, bevelUnits: 0.3, glows: true},
    ],
};

export const BOSSES: readonly CreatureArt[] = [HIVE_QUEEN, JUGGERNAUT, TWIN_LANCER];

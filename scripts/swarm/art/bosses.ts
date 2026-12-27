import type {CreatureArt} from "./enemies";
import {bothSides, capsule, circle, ellipse, polygon, ring, turned, union} from "./shapes";

const FULL_TURN = Math.PI * 2;
const BOSS_HEADINGS = 16;

const HIVE_QUEEN: CreatureArt = {
    name: "hiveQueen", sizeUnits: 19, headings: BOSS_HEADINGS, frames: 4, outlineRgb: "#240838",
    partsAt: cycle => {
        const flap = Math.sin(cycle * FULL_TURN), glow = 0.2 * Math.cos(cycle * FULL_TURN);
        return [
            {shape: bothSides(turned(ellipse(-0.6, 5, 1.8, 3.6), 0.35 + flap * 0.14, [0, 1.5])), tones: ["#6428a0"]},
            {shape: bothSides(turned(ellipse(1.3, 4.9, 1.9, 3.6), -0.4 - flap * 0.14, [0, 1.5])), tones: ["#6428a0", "#a040d8"], bevelUnits: 0.8},
            {shape: bothSides(turned(capsule([1.3, 2], [1.3, 7.2], 0.26), -0.4 - flap * 0.14, [0, 1.5])), tones: ["#f0a8ff"]},
            {shape: bothSides(capsule([4, 0.9], [5.9, 0.9], 0.3)), tones: ["#6428a0"]},
            {shape: union(ellipse(-3.2, 0, 3.4, 2.8), ellipse(0.4, 0, 2.6, 2.6)), tones: ["#6428a0", "#a040d8", "#f0a8ff"], bevelUnits: 2.2},
            {shape: union(...[-5.1, -3.7, -2.3].map((x, i) => capsule([x, -1 - i * 0.4], [x, 1 + i * 0.4], 0.35))), tones: ["#ffb030"]},
            {shape: ellipse(3.2, 0, 1.6, 1.8), tones: ["#a040d8", "#f0a8ff"], bevelUnits: 1.2},
            {shape: circle(0.2, 0, 1.7), tones: ["#ffb030"]},
            {shape: circle(0.2, 0, 1.2), tones: ["#ff4080"]},
            {shape: circle(0.2, 0, 0.6 + glow), tones: ["#ffffff"]},
            {shape: bothSides(circle(3.9, 0.95, 0.5)), tones: ["#ffffff"]},
        ];
    },
};

const JUGGERNAUT: CreatureArt = {
    name: "juggernaut", sizeUnits: 16, headings: BOSS_HEADINGS, frames: 2, outlineRgb: "#10142a",
    partsAt: cycle => [
        {shape: bothSides(polygon([[4.2, 3.4], [3.3, 5.6], [-4.2, 5.6], [-5, 4], [-4.6, 3]])), tones: ["#505874"]},
        {shape: bothSides(union(...[-3.8, -1.8, 0.2, 2.2].map(x => capsule([x + cycle * 2, 4.3], [x + cycle * 2, 5.1], 0.35)))), tones: ["#98a2bc"]},
        {shape: bothSides(ellipse(-5.5 - cycle, 1.8, 1, 0.9)), tones: ["#ffa040"]},
        {shape: polygon([[5.4, 1.2], [4.6, 3], [2.9, 4.1], [-3.5, 4.1], [-4.9, 2.8], [-4.9, -2.8], [-3.5, -4.1], [2.9, -4.1], [4.6, -3], [5.4, -1.2]]), tones: ["#505874", "#98a2bc", "#e4ecff"], bevelUnits: 1.6},
        {shape: polygon([[7, 0], [5, 3], [4, 2.6], [5, 0], [4, -2.6], [5, -3]]), tones: ["#e4ecff"]},
        {shape: circle(-0.7, 0, 2.2), tones: ["#505874"]},
        {shape: ring(-0.7, 0, 1.4, 0.3), tones: ["#ff7030"]},
        {shape: circle(-0.7, 0, 0.7), tones: ["#ffe080"]},
        {shape: bothSides(capsule([3.4, 0.9], [2.9, 2.2], 0.36)), tones: ["#ff3030"]},
    ],
};

const TWIN_LANCER: CreatureArt = {
    name: "twinLancer", sizeUnits: 14, headings: BOSS_HEADINGS, frames: 2, outlineRgb: "#062a38",
    partsAt: cycle => [
        {shape: bothSides(ellipse(-3.6 - cycle, 0.75, 0.9, 0.5)), tones: ["#ffffff"]},
        {shape: bothSides(polygon([[1.2, 0.7], [-1.6, 5.2], [-4, 5.5], [-2.7, 0.7]])), tones: ["#1860c8", "#3890ff"], bevelUnits: 0.8},
        {shape: bothSides(capsule([-3.5, 5.2], [0.4, 4.8], 0.3)), tones: ["#ffffff"]},
        {shape: bothSides(polygon([[2.4, 0.5], [-0.2, 3.5], [-1.6, 3.7], [-1, 0.5]])), tones: ["#208870"]},
        {shape: polygon([[3.6, 0.9], [0, 1.45], [-3.1, 1.2], [-3.1, -1.2], [0, -1.45], [3.6, -0.9]]), tones: ["#208870", "#40d8a8"], bevelUnits: 1.2},
        {shape: polygon([[6.4, 0], [3.2, 0.8], [1.6, 0.4], [1.6, -0.4], [3.2, -0.8]]), tones: ["#ffffff"]},
        {shape: ellipse(0, 0, 1, 0.55), tones: ["#ff60d0"]},
    ],
};

export const BOSSES: readonly CreatureArt[] = [HIVE_QUEEN, JUGGERNAUT, TWIN_LANCER];

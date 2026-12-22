import type {CreatureArt} from "./enemies";
import type {Part} from "./painter";
import type {Shape} from "./shapes";
import {bothSides, capsule, circle, ellipse, polygon, union} from "./shapes";

const BANK_FRAMES = 3;
const BANKED_WING_SCALE = 0.55;
const SHIP_SIZE_UNITS = 7.5;
const SHIP_HEADINGS = 32;

function banked(shape: Shape, cycle: number): Shape {
    const frame = Math.round(cycle * BANK_FRAMES), folded = frame === 0 ? 0 : frame === 1 ? -1 : 1;
    return (x, y) => shape(x, Math.sign(y) === folded ? y / BANKED_WING_SCALE : y);
}

function engines(y: number): Part {
    return {shape: bothSides(ellipse(-1.95, y, 0.3, 0.32)), rgb: 0xa8f4ff, bevelUnits: 0.2, glows: true};
}

export const INTERCEPTOR: CreatureArt = {
    name: "interceptor", sizeUnits: SHIP_SIZE_UNITS, headings: SHIP_HEADINGS, frames: BANK_FRAMES,
    partsAt: cycle => [
        {shape: banked(bothSides(polygon([[0.9, 0.4], [-0.9, 2.7], [-2.1, 2.75], [-1.5, 0.4]])), cycle), rgb: 0x1f9cc8, bevelUnits: 0.4},
        {shape: banked(bothSides(capsule([-1.7, 2.65], [0.3, 2.55], 0.17)), cycle), rgb: 0xe8fbff, bevelUnits: 0.2},
        engines(0.55),
        {shape: polygon([[3.1, 0], [1.4, 0.75], [-1.8, 0.95], [-1.8, -0.95], [1.4, -0.75]]), rgb: 0x40e0ff, bevelUnits: 0.7},
        {shape: bothSides(capsule([-1.5, 0.75], [0.4, 0.62], 0.12)), rgb: 0xffffff, bevelUnits: 0.2},
        {shape: ellipse(0.9, 0, 0.85, 0.36), rgb: 0x123a70, bevelUnits: 0.4},
        {shape: ellipse(1.15, -0.1, 0.3, 0.13), rgb: 0xffffff, bevelUnits: 0.2, glows: true},
    ],
};

export const BULWARK: CreatureArt = {
    name: "bulwark", sizeUnits: SHIP_SIZE_UNITS, headings: SHIP_HEADINGS, frames: BANK_FRAMES,
    partsAt: cycle => [
        {shape: banked(bothSides(polygon([[1.7, 1], [1.2, 2.5], [-1.4, 2.8], [-2, 2], [-1.7, 0.8]])), cycle), rgb: 0x4c9c34, bevelUnits: 0.5},
        {shape: banked(bothSides(capsule([1.1, 1.9], [2.1, 1.75], 0.24)), cycle), rgb: 0xe4ffd8, bevelUnits: 0.2},
        engines(0.75),
        {shape: polygon([[2.7, 0.5], [1.9, 1.25], [-1.9, 1.35], [-1.9, -1.35], [1.9, -1.25], [2.7, -0.5]]), rgb: 0x88e868, bevelUnits: 0.6},
        {shape: union(capsule([-1.2, -0.75], [-1.2, 0.75], 0.17), capsule([-0.5, -0.85], [-0.5, 0.85], 0.17)), rgb: 0x3a7828, bevelUnits: 0.2},
        {shape: ellipse(1.15, 0, 0.75, 0.5), rgb: 0x10402c, bevelUnits: 0.4},
        {shape: ellipse(1.35, -0.16, 0.28, 0.15), rgb: 0xffffff, bevelUnits: 0.2, glows: true},
    ],
};

export const STRIKER: CreatureArt = {
    name: "striker", sizeUnits: SHIP_SIZE_UNITS, headings: SHIP_HEADINGS, frames: BANK_FRAMES,
    partsAt: cycle => [
        {shape: banked(bothSides(polygon([[-0.9, 0.4], [1.9, 2.5], [0.1, 2.5], [-2.3, 1.2], [-2, 0.4]])), cycle), rgb: 0xc84c18, bevelUnits: 0.4},
        {shape: banked(bothSides(capsule([0.3, 2.4], [2.2, 2.4], 0.15)), cycle), rgb: 0xfff0c8, bevelUnits: 0.2},
        engines(0.4),
        {shape: polygon([[3.3, 0], [0.9, 0.6], [-1.9, 0.8], [-1.9, -0.8], [0.9, -0.6]]), rgb: 0xff9040, bevelUnits: 0.6},
        {shape: capsule([-1.7, 0], [-0.4, 0], 0.17), rgb: 0xfff0c8, bevelUnits: 0.2},
        {shape: ellipse(0.75, 0, 0.8, 0.31), rgb: 0x502048, bevelUnits: 0.4},
        {shape: circle(1.05, -0.08, 0.14), rgb: 0xffffff, bevelUnits: 0.2, glows: true},
    ],
};

export const SHIPS: readonly CreatureArt[] = [INTERCEPTOR, BULWARK, STRIKER];

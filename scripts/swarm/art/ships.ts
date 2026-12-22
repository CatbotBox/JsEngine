import type {CreatureArt} from "./enemies";
import type {Part} from "./painter";
import {bothSides, capsule, ellipse, polygon} from "./shapes";
import type {Shape} from "./shapes";

const BANK_FRAMES = 3;
const BANKED_WING_SCALE = 0.6;
const SHIP_SIZE_UNITS = 8;
const SHIP_HEADINGS = 32;
const SHIP_FRAME = {sizeUnits: SHIP_SIZE_UNITS, headings: SHIP_HEADINGS, frames: BANK_FRAMES} as const;

function banked(shape: Shape, cycle: number): Shape {
    const frame = Math.round(cycle * BANK_FRAMES), folded = frame === 0 ? 0 : frame === 1 ? -1 : 1;
    return (x, y) => shape(x, Math.sign(y) === folded ? y / BANKED_WING_SCALE : y);
}

function engines(y: number): Part {
    return {shape: bothSides(ellipse(-2.1, y, 0.5, 0.4)), tones: [0xffffff]};
}

const INTERCEPTOR: CreatureArt = {
    ...SHIP_FRAME, name: "interceptor", outlineRgb: 0x06203c,
    partsAt: cycle => [
        {shape: banked(bothSides(polygon([[1, 0.4], [-0.7, 2.9], [-2.3, 2.9], [-1.5, 0.4]])), cycle), tones: [0x146890, 0x20a0d0], bevelUnits: 0.6},
        {shape: banked(bothSides(capsule([-1.9, 2.75], [0.2, 2.75], 0.26)), cycle), tones: [0xffffff]},
        engines(0.75),
        {shape: polygon([[3.3, 0], [1.4, 0.95], [-1.7, 1.05], [-1.7, -1.05], [1.4, -0.95]]), tones: [0x20a0d0, 0x40e0ff, 0xb0f8ff], bevelUnits: 1.1},
        {shape: ellipse(0.8, 0, 0.9, 0.42), tones: [0x06203c]},
    ],
};

const BULWARK: CreatureArt = {
    ...SHIP_FRAME, name: "bulwark", outlineRgb: 0x0c2c10,
    partsAt: cycle => [
        {shape: banked(bothSides(polygon([[1.7, 1], [1.2, 2.7], [-1.4, 3], [-2.2, 2.1], [-1.7, 0.8]])), cycle), tones: [0x3c8c30, 0x88e868]},
        {shape: banked(bothSides(capsule([1.1, 2], [2.3, 2], 0.3)), cycle), tones: [0xffffff]},
        engines(0.9),
        {shape: polygon([[2.9, 0.5], [2, 1.4], [-1.9, 1.45], [-1.9, -1.45], [2, -1.4], [2.9, -0.5]]), tones: [0x3c8c30, 0x88e868, 0xd8ffc0]},
        {shape: capsule([-1, -0.8], [-1, 0.8], 0.28), tones: [0x3c8c30]},
        {shape: ellipse(1.1, 0, 0.8, 0.55), tones: [0x0c2c10]},
    ],
};

const STRIKER: CreatureArt = {
    ...SHIP_FRAME, name: "striker", outlineRgb: 0x3c1008,
    partsAt: cycle => [
        {shape: banked(bothSides(polygon([[-0.9, 0.4], [1.7, 2.7], [-0.1, 2.7], [-2.5, 1.3], [-2, 0.4]])), cycle), tones: [0x983010, 0xd85820], bevelUnits: 0.6},
        {shape: banked(bothSides(capsule([0.4, 2.6], [2.4, 2.6], 0.27)), cycle), tones: [0xfff0c8]},
        engines(0.6),
        {shape: polygon([[3.5, 0], [0.9, 0.85], [-1.8, 0.95], [-1.8, -0.95], [0.9, -0.85]]), tones: [0xd85820, 0xff9040, 0xffd090]},
        {shape: ellipse(0.7, 0, 0.9, 0.4), tones: [0x3c1008]},
    ],
};

export const SHIPS: readonly CreatureArt[] = [INTERCEPTOR, BULWARK, STRIKER];

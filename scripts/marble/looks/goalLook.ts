import {PaintedMesh} from "../paintedMesh";
import type {Paint} from "../paintedMesh";
import {domeBands, inlay, rectangle, turned} from "../shapes";
import {METAL} from "./paints";

const CHECK_PAINTS = {
    checkLight: {color: "#dedede", glow: 0.06, gloss: 0.3},
    checkDark: {color: "#565656", gloss: 0.3},
} satisfies Record<string, Paint>;
const POLE_SEGMENTS = 8;
const POLE = {radius: 0.035, height: 1.3, ballSteps: 2, foot: 0.1, footTop: 0.05, ball: 0.07};
const CLOTH = {columns: 6, rows: 4, width: 0.78, height: 0.52, top: 1.26, gap: 0.03};
const CLOTH_PAINTS = {
    clothLight: {color: "#f6fff2", glow: 0.35},
    clothDark: {color: "#1fa24a", glow: 0.3},
} satisfies Record<string, Paint>;
const EVEN = 2;
const HALF = 0.5;
const TOWARD_CAMERA = -1;

export function goalCheckMesh(paint: keyof typeof CHECK_PAINTS): PaintedMesh {
    const mesh = new PaintedMesh("GoalCheck", CHECK_PAINTS);
    inlay(mesh, paint, 0, rectangle([-HALF, -HALF], [HALF, HALF]));
    return mesh;
}

export function flagPoleMesh(): PaintedMesh {
    const mesh = new PaintedMesh("FlagPole", METAL), {radius, height, foot, footTop, ball} = POLE;
    turned(mesh, POLE_SEGMENTS, [
        ...domeBands("brass", [0, height + ball], [ball, height], POLE.ballSteps),
        {paint: "brass", inner: [ball, height], outer: [radius, height - ball]},
        {paint: "steelEdge", inner: [radius, height - ball], outer: [radius, footTop], innerNormal: [1, 0], outerNormal: [1, 0]},
        {paint: "brass", inner: [radius, footTop], outer: [foot, 0]},
    ]);
    return mesh;
}

export function flagClothMesh(): PaintedMesh {
    const mesh = new PaintedMesh("FlagCloth", CLOTH_PAINTS), {columns, rows, width, height, top, gap} = CLOTH;
    for (let column = 0; column < columns; column++) {
        for (let row = 0; row < rows; row++) {
            const x0 = -gap - width * column / columns, x1 = -gap - width * (column + 1) / columns, y0 = top - height * row / rows, y1 = top - height * (row + 1) / rows;
            const paint = (column + row) % EVEN === 0 ? "clothLight" : "clothDark";
            for (const side of [TOWARD_CAMERA, -TOWARD_CAMERA]) mesh.flat(paint, [0, 0, side], [[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]]);
        }
    }
    return mesh;
}

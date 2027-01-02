import {Canvas} from "../../shopkeeper/art/canvas";
import type {Picture} from "../../shopkeeper/art/canvas";
import {flat, shaded} from "../../shopkeeper/art/ink";
import type {Ink} from "../../shopkeeper/art/ink";
import type {SheetClip} from "../../shopkeeper/art/sheets";
import {BRASS, DARK_STEEL, HOLE, STEEL} from "./palette";

const COPPER_WHEEL: Ink = shaded("#e39a63", "#b8683a", "#7d4022");
const FIRE: Ink = flat("#ff8a2b");
const FLAME: Ink = flat("#ffd76a");
const WIDTH_PX = 188;
const HEIGHT_PX = 90;
const FRAMES = 10;
const FRAME_MS = 90;
const TEETH_EACH_LOOP = 2;
const TEETH = 12;
const TOOTH_RAD = Math.PI * 2 / TEETH;

function wheel(canvas: Canvas, x: number, y: number, radius: number, turnedRad: number, ink: Ink): void {
    const isTooth = (angle: number): boolean => ((angle - turnedRad) % TOOTH_RAD + TOOTH_RAD) % TOOTH_RAD < TOOTH_RAD / 2;
    canvas.layer(layer => layer.fill((atX, atY) => Math.hypot(atX - x, atY - y) < (isTooth(Math.atan2(atY - y, atX - x)) ? radius : radius - 7), ink));
    canvas.layer(layer => layer.ellipse(x, y, radius * 0.55, radius * 0.55, DARK_STEEL));
    for (let spoke = 0; spoke < 3; spoke++) {
        const angle = turnedRad + spoke * Math.PI / 3, reach = radius * 0.5;
        canvas.layer(layer => layer.limb([[x - Math.cos(angle) * reach, y - Math.sin(angle) * reach], [x + Math.cos(angle) * reach, y + Math.sin(angle) * reach]], 6, ink));
    }
    canvas.layer(layer => layer.ellipse(x, y, 7, 7, STEEL)).detail(layer => layer.ellipse(x, y, 2.5, 2.5, HOLE));
}

function machineAt(frame: number): Picture {
    const canvas = new Canvas(WIDTH_PX, HEIGHT_PX), turnedRad = frame / FRAMES * TEETH_EACH_LOOP * TOOTH_RAD, flicker = frame % 2 * 2, lift = Math.round(Math.sin(frame / FRAMES * Math.PI * 2) * 5);
    for (const x of [78, 110]) canvas.layer(layer => layer.rect(x - 4, 0, 8, 26 + (x < 94 ? lift : -lift), STEEL)).layer(layer => layer.rect(x - 8, 22 + (x < 94 ? lift : -lift), 16, 8, BRASS));
    wheel(canvas, 38, 46, 42, turnedRad, BRASS);
    wheel(canvas, 150, 46, 42, -turnedRad, COPPER_WHEEL);
    canvas.layer(layer => layer.rect(70, 40, 48, 48, DARK_STEEL)).layer(layer => layer.rect(66, 38, 56, 6, BRASS)).layer(layer => layer.ellipse(94, 70, 18, 16, HOLE));
    canvas.detail(layer => layer.ellipse(94, 74, 15, 10 + flicker, FIRE).ellipse(94, 77, 8, 6 + flicker, FLAME));
    return canvas;
}

export function gateMachineClips(): SheetClip[] {
    return [{name: "run", frameMs: FRAME_MS, loop: "Loop", pictures: Array.from({length: FRAMES}, (_, frame) => machineAt(frame))}];
}

import type {Canvas, Point} from "../canvas";
import {flat, inShade} from "../ink";
import type {Ink} from "../ink";
import type {Pose} from "./pose";

export const FRAME_WIDTH_PX = 45;
export const HEADROOM_PX = 5;
export const FRAME_HEIGHT_PX = 51 + HEADROOM_PX * 2;
export const CENTRE_X = 22;
export const GROUND_Y = 42;
export const HIP_Y = 31;
export const SHOULDER_Y = 21;
export const HEAD_LEFT = 16;
export const HEAD_TOP = 7;
const ANKLE_ABOVE_GROUND_PX = 4;
const BOOT_WIDTH_PX = 6;
const FAR_SHADE = 0.28;
const HALF = 0.5;
const ELBOW_BACK_PX = 1.5;
const SHADOW = flat(0x120a0c, 90);
const BOOT_ROWS = [
    "bbbb  ",
    "bbbbb ",
    "bbbbbb",
    "bbbbbb",
];
const HAND_ROWS = [
    "ss ",
    "sss",
    " ss",
];

export interface LegInks {
    readonly trousers: Ink;
    readonly boots: Ink;
}

export interface ArmInks {
    readonly sleeve: Ink;
    readonly hand: Ink;
}

function drawLeg(canvas: Canvas, hipX: number, hipY: number, [footX, lift]: Point, {trousers, boots}: LegInks): void {
    const ankleX = CENTRE_X + footX, ankleY = GROUND_Y - ANKLE_ABOVE_GROUND_PX + lift, kneeX = (hipX + ankleX) * HALF + Math.max(0, -lift);
    canvas.layer(layer => layer.limb([[hipX, hipY], [kneeX, (hipY + ankleY) * HALF], [ankleX, ankleY]], 4.4, trousers));
    canvas.layer(layer => layer.stamp(BOOT_ROWS, Math.round(ankleX - BOOT_WIDTH_PX * HALF + HALF), Math.round(ankleY), {b: boots}));
}

export function drawLegs(canvas: Canvas, pose: Pose, inks: LegInks, hipY: number = HIP_Y): void {
    drawLeg(canvas, CENTRE_X + 2, hipY + pose.bobPx, pose.farFoot, {trousers: inShade(inks.trousers, FAR_SHADE), boots: inShade(inks.boots, FAR_SHADE)});
    drawLeg(canvas, CENTRE_X - 2, hipY + pose.bobPx, pose.nearFoot, inks);
}

function drawArm(canvas: Canvas, shoulder: Point, [handX, handY]: Point, {sleeve, hand}: ArmInks): void {
    const wrist: Point = [CENTRE_X + handX, shoulder[1] + handY], elbow: Point = [(shoulder[0] + wrist[0]) * HALF - ELBOW_BACK_PX * Math.sign(handX), (shoulder[1] + wrist[1]) * HALF + 1];
    const reachX = wrist[0] - elbow[0], reachY = wrist[1] - elbow[1], reach = Math.max(1, Math.hypot(reachX, reachY));
    canvas.layer(layer => layer.limb([shoulder, elbow, wrist], 4.2, sleeve));
    canvas.layer(layer => layer.stamp(HAND_ROWS, Math.round(wrist[0] - 1.5 + reachX / reach * 2), Math.round(wrist[1] - 1.5 + reachY / reach * 2), {s: hand}));
}

export function drawFarArm(canvas: Canvas, pose: Pose, {sleeve, hand}: ArmInks, shoulderY: number = SHOULDER_Y): void {
    drawArm(canvas, [CENTRE_X + 5 + pose.leanPx, shoulderY + pose.bobPx], pose.farHand, {sleeve: inShade(sleeve, FAR_SHADE), hand});
}

export function drawNearArm(canvas: Canvas, pose: Pose, inks: ArmInks, shoulderY: number = SHOULDER_Y): void {
    drawArm(canvas, [CENTRE_X - 5 + pose.leanPx, shoulderY + pose.bobPx], pose.nearHand, inks);
}

export function headPlace(pose: Pose, top: number = HEAD_TOP): Point {
    return [HEAD_LEFT + pose.leanPx, top + pose.bobPx + pose.headDropPx];
}

export function drawGroundShadow(canvas: Canvas, radiusX: number): void {
    canvas.beneath(layer => layer.ellipse(CENTRE_X, GROUND_Y, radiusX, 2.6, SHADOW));
}

export function shifted(points: readonly Point[], dx: number, dy: number): readonly Point[] {
    return points.map(([x, y]) => [x + dx, y + dy]);
}

import type {Canvas, Point} from "../canvas";
import {flat, inShade, shaded} from "../ink";
import type {Ink} from "../ink";
import {SHINE} from "../materials";
import {ArmPlace, Facing, Holding} from "./pose";
import type {Pose} from "./pose";
import {GOLD} from "./wardrobe";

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
const SHADOW = flat("#120a0c", 90);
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
const PURSE_ROWS = [
    " p p ",
    " ttt ",
    "ppppp",
    "ppppp",
    " ppp ",
];
const PURSE = shaded("#f0d8a8", "#d0aa70", "#94703f");
const PURSE_LEFT_OF_HAND_PX = 1;
const COIN_ROWS = [
    " cc ",
    "cwcc",
    "cccc",
    " cc ",
];
const COIN_ABOVE_HAND_PX = 6;
const SHOULDER_OUT_PX = 5;
const CARRIED_FROM_Y = 22;
const HEAD_MIDDLE_PX = 6;
const CHILD_REACH: Point = [0.8, 0.6];
const CHILD_STRIDE: Point = [0.75, 1];

export interface LegInks {
    readonly trousers: Ink;
    readonly boots: Ink;
}

export interface ArmLook {
    readonly sleeve: Ink;
    readonly farSleeve?: Ink;
    readonly hand: Ink;
    readonly shoulderY?: number;
}

interface Arm {
    readonly shoulder: Point;
    readonly hand: Point;
    readonly elbowOrNullForBent: Point | null;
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

function drawArm(canvas: Canvas, {shoulder, hand: [handX, handY], elbowOrNullForBent}: Arm, {sleeve, hand}: ArmLook): void {
    const wrist: Point = [CENTRE_X + handX, shoulder[1] + handY];
    const elbow: Point = elbowOrNullForBent === null
        ? [(shoulder[0] + wrist[0]) * HALF - ELBOW_BACK_PX * Math.sign(handX), (shoulder[1] + wrist[1]) * HALF + 1]
        : [CENTRE_X + elbowOrNullForBent[0], shoulder[1] + elbowOrNullForBent[1]];
    const reachX = wrist[0] - elbow[0], reachY = wrist[1] - elbow[1], reach = Math.max(1, Math.hypot(reachX, reachY));
    canvas.layer(layer => layer.limb([shoulder, elbow, wrist], 4.2, sleeve));
    canvas.layer(layer => layer.stamp(HAND_ROWS, Math.round(wrist[0] - 1.5 + reachX / reach * 2), Math.round(wrist[1] - 1.5 + reachY / reach * 2), {s: hand}));
}

function drawPurse(canvas: Canvas, [handX, handY]: Point, shoulderY: number): void {
    canvas.layer(layer => layer.stamp(PURSE_ROWS, Math.round(CENTRE_X + handX) - PURSE_LEFT_OF_HAND_PX, Math.round(shoulderY + handY), {p: PURSE, t: GOLD}));
}

function drawCoin(canvas: Canvas, [handX, handY]: Point, shoulderY: number, risePx: number): void {
    canvas.layer(layer => layer.stamp(COIN_ROWS, Math.round(CENTRE_X + handX), Math.round(shoulderY + handY) - COIN_ABOVE_HAND_PX - risePx, {c: GOLD, w: SHINE}));
}

export function drawArms(canvas: Canvas, pose: Pose, place: ArmPlace, look: ArmLook): void {
    const shoulderY = (look.shoulderY ?? SHOULDER_Y) + pose.bobPx;
    const farLook: ArmLook = {...look, sleeve: inShade(look.farSleeve ?? look.sleeve, FAR_SHADE)}, nearLook: ArmLook = place === ArmPlace.BehindBody ? {...look, sleeve: inShade(look.sleeve, FAR_SHADE)} : look;
    if (pose.farArm === place) {
        drawArm(canvas, {shoulder: [CENTRE_X + SHOULDER_OUT_PX + pose.leanPx, shoulderY], hand: pose.farHand, elbowOrNullForBent: pose.farElbowOrNullForBent}, farLook);
        if (pose.holding === Holding.Coin) drawCoin(canvas, pose.farHand, shoulderY, pose.coinRisePx);
    }
    if (pose.nearArm === place) {
        drawArm(canvas, {shoulder: [CENTRE_X - SHOULDER_OUT_PX + pose.leanPx, shoulderY], hand: pose.nearHand, elbowOrNullForBent: pose.nearElbowOrNullForBent}, nearLook);
        if (pose.holding === Holding.Purse) drawPurse(canvas, pose.nearHand, shoulderY);
    }
}

export function drawTorso(canvas: Canvas, pose: Pose, points: readonly Point[], ink: Ink): void {
    canvas.layer(layer => layer.polygon(shifted(points, CENTRE_X + pose.leanPx, pose.bobPx), ink));
}

export function drawFacing(canvas: Canvas, pose: Pose, draw: () => void): void {
    if (pose.facing === Facing.Back) canvas.turned(HEAD_LEFT + HEAD_MIDDLE_PX + pose.leanPx + pose.headShiftPx, draw);
    else draw();
}

export function headPlace(pose: Pose, top: number = HEAD_TOP): Point {
    return [HEAD_LEFT + pose.leanPx + pose.headShiftPx, top + pose.bobPx + pose.headDropPx];
}

function handSpot([handX, handY]: Point, bobPx: number, [reachX, reachY]: Point): Point {
    return [Math.round(CENTRE_X + handX) + reachX, Math.round(CARRIED_FROM_Y + bobPx + handY) + reachY];
}

export function nearHandSpot(pose: Pose, reach: Point): Point {
    return handSpot(pose.nearHand, pose.bobPx, reach);
}

export function farHandSpot(pose: Pose, reach: Point): Point {
    return handSpot(pose.farHand, pose.bobPx, reach);
}

export function drawGroundShadow(canvas: Canvas, radiusX: number): void {
    canvas.beneath(layer => layer.ellipse(CENTRE_X, GROUND_Y, radiusX, 2.6, SHADOW));
}

export function shifted(points: readonly Point[], dx: number, dy: number): readonly Point[] {
    return points.map(([x, y]) => [x + dx, y + dy]);
}

function scaled([x, y]: Point, [shareX, shareY]: Point): Point {
    return [x * shareX, y * shareY];
}

export function childSized(pose: Pose): Pose {
    return {
        ...pose, nearHand: scaled(pose.nearHand, CHILD_REACH), farHand: scaled(pose.farHand, CHILD_REACH), nearFoot: scaled(pose.nearFoot, CHILD_STRIDE), farFoot: scaled(pose.farFoot, CHILD_STRIDE),
        nearElbowOrNullForBent: pose.nearElbowOrNullForBent && scaled(pose.nearElbowOrNullForBent, CHILD_REACH), farElbowOrNullForBent: pose.farElbowOrNullForBent && scaled(pose.farElbowOrNullForBent, CHILD_REACH),
    };
}

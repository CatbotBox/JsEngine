import type {HexColorText} from "../../../src/engine/rendering";
import {Canvas} from "../../shopkeeper/art/canvas";
import type {Picture} from "../../shopkeeper/art/canvas";
import {flat, shaded} from "../../shopkeeper/art/ink";
import type {Ink} from "../../shopkeeper/art/ink";
import {mirrored} from "../../shopkeeper/art/sheets";
import type {SheetClip} from "../../shopkeeper/art/sheets";
import {LAMP_GLASS} from "./palette";

export const FRAME_WIDTH_PX = 26;
export const FRAME_HEIGHT_PX = 32;
export const MIDDLE_PX = 13;
type SkinColors = readonly [light: HexColorText, base: HexColorText, dark: HexColorText];

const WALK_FRAME_MS = 110;
const IDLE_FRAME_MS = 600;
const PALE: SkinColors = ["#ffe6cf", "#f5c8a4", "#cf9874"];
const TAN: SkinColors = ["#f3c896", "#d79c66", "#a66d42"];
const BROWN: SkinColors = ["#c98f62", "#a1683f", "#734527"];
const DARK: SkinColors = ["#98694a", "#74492f", "#4f2f1e"];
const EYE: Ink = flat("#20141a");
const BOOT: Ink = shaded("#7a5a48", "#56392c", "#3a241c");
const PACK: Ink = shaded("#c9a06a", "#98703f", "#6b4a28");
const BELT: Ink = flat("#3a2c33");

export const Facing = {Down: "Down", Up: "Up", Right: "Right"} as const;

export type Facing = typeof Facing[keyof typeof Facing];

export interface Pose {
    readonly facing: Facing;
    readonly stride: number;
    readonly rise: number;
}

interface SuitColors {
    readonly suit: readonly [light: HexColorText, base: HexColorText, dark: HexColorText];
    readonly skin: SkinColors;
    readonly helmet: readonly [light: HexColorText, base: HexColorText, dark: HexColorText];
}

const YELLOW_HELMET: SuitColors["helmet"] = ["#fff0a0", "#f5c431", "#b98516"];
const WHITE_HELMET: SuitColors["helmet"] = ["#ffffff", "#dfe7ec", "#9dabb5"];

export const DIGGER_SUITS: readonly SuitColors[] = [
    {suit: ["#ff9b7a", "#e2553a", "#a13327"], skin: PALE, helmet: YELLOW_HELMET},
    {suit: ["#8fc4ff", "#3c83dc", "#2757a0"], skin: BROWN, helmet: YELLOW_HELMET},
    {suit: ["#a5e07c", "#4fa83c", "#31702b"], skin: TAN, helmet: YELLOW_HELMET},
    {suit: ["#d7a5ff", "#9452d6", "#623096"], skin: DARK, helmet: YELLOW_HELMET},
    {suit: ["#ffc27a", "#ee8419", "#a9560d"], skin: BROWN, helmet: WHITE_HELMET},
    {suit: ["#8cefe0", "#22aa9c", "#157067"], skin: PALE, helmet: WHITE_HELMET},
    {suit: ["#ffa6cf", "#e0488f", "#982a5f"], skin: DARK, helmet: WHITE_HELMET},
    {suit: ["#9aa6b8", "#55637a", "#374154"], skin: TAN, helmet: WHITE_HELMET},
];

export function feetOf({facing, stride}: Pose): readonly (readonly [number, number])[] {
    return facing === Facing.Right ? [[MIDDLE_PX - 1 - stride * 2, 28 - Math.max(0, -stride)], [MIDDLE_PX + 1 + stride * 2, 28 - Math.max(0, stride)]] : [[MIDDLE_PX - 4, 28 - Math.max(0, stride)], [MIDDLE_PX + 4, 28 - Math.max(0, -stride)]];
}

function pictureOf({suit, skin, helmet}: SuitColors, {facing, stride, rise}: Pose): Picture {
    const suitInk = shaded(...suit), helmetInk = shaded(...helmet), skinInk = shaded(...skin), top = 1 + rise, isSide = facing === Facing.Right, canvas = new Canvas(FRAME_WIDTH_PX, FRAME_HEIGHT_PX);
    const feet = feetOf({facing, stride, rise});
    for (const [x, y] of feet) canvas.layer(layer => layer.ellipse(x, y, 3.5, 2.5, BOOT));
    if (isSide) canvas.layer(layer => layer.ellipse(MIDDLE_PX - 6, top + 19, 4, 5, PACK));
    canvas.layer(layer => layer.ellipse(MIDDLE_PX, top + 20, isSide ? 6.5 : 8, 6.5, suitInk));
    canvas.detail(layer => layer.rect(MIDDLE_PX - (isSide ? 5 : 6), top + 22, isSide ? 11 : 13, 1, BELT));
    if (isSide) canvas.layer(layer => layer.ellipse(MIDDLE_PX + 1 - stride * 2, top + 20, 2.5, 2.5, skinInk));
    else for (const side of [-1, 1]) canvas.layer(layer => layer.ellipse(MIDDLE_PX + side * 8.5, top + 20 + side * stride, 2.5, 2.5, skinInk));
    if (facing === Facing.Up) canvas.layer(layer => layer.rect(MIDDLE_PX - 5, top + 16, 10, 8, PACK));
    canvas.layer(layer => layer.ellipse(MIDDLE_PX, top + 10, 8.5, 8, facing === Facing.Up ? helmetInk : skinInk));
    canvas.layer(layer => layer.fill((x, y) => ((x - MIDDLE_PX) / 9.5) ** 2 + ((y - top - 9) / 8.5) ** 2 <= 1 && y < top + 8, helmetInk).rect(MIDDLE_PX - 10, top + 7, isSide ? 22 : 20, 2, helmetInk));
    if (facing === Facing.Down) {
        canvas.detail(layer => layer.rect(MIDDLE_PX - 4, top + 11, 2, 3, EYE).rect(MIDDLE_PX + 3, top + 11, 2, 3, EYE));
        canvas.layer(layer => layer.ellipse(MIDDLE_PX, top + 4, 3, 2.5, LAMP_GLASS));
    }
    if (isSide) {
        canvas.detail(layer => layer.rect(MIDDLE_PX + 4, top + 11, 2, 3, EYE));
        canvas.layer(layer => layer.ellipse(MIDDLE_PX + 8, top + 4, 2, 2.5, LAMP_GLASS));
    }
    return canvas.outline();
}

const WALK_POSES: readonly Omit<Pose, "facing">[] = [{stride: 1, rise: 0}, {stride: 0, rise: 1}, {stride: -1, rise: 0}, {stride: 0, rise: 1}];
const IDLE_POSES: readonly Omit<Pose, "facing">[] = [{stride: 0, rise: 0}, {stride: 0, rise: 1}];

export function diggerClips(colors: SuitColors): SheetClip[] {
    return figureClips(pose => pictureOf(colors, pose));
}

export function figureClips(draw: (pose: Pose) => Picture): SheetClip[] {
    const clip = (name: string, frameMs: number, pictures: readonly Picture[]): SheetClip => ({name, frameMs, loop: "Loop", pictures});
    return [["idle", IDLE_FRAME_MS, IDLE_POSES] as const, ["walk", WALK_FRAME_MS, WALK_POSES] as const].flatMap(([name, frameMs, poses]) => {
        const facing = (direction: Facing): Picture[] => poses.map(pose => draw({facing: direction, ...pose})), right = facing(Facing.Right);
        return [clip(`${name}Down`, frameMs, facing(Facing.Down)), clip(`${name}Up`, frameMs, facing(Facing.Up)), clip(`${name}Right`, frameMs, right), clip(`${name}Left`, frameMs, right.map(mirrored))];
    });
}

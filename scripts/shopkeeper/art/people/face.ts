import {flat, shaded} from "../ink";
import type {Ink, Palette} from "../ink";
import type {Canvas} from "../canvas";
import {Mood} from "./pose";

export const HEAD_WIDTH_PX = 13;
export const HEAD_HEIGHT_PX = 12;
const EYE = flat(0x2a1a22);
const EYE_SHINE = flat(0xf8f4ec);
const MOUTH = flat(0x7a2c30);
const TEETH = flat(0xf4ead8);
const FLUSHED = shaded(0xf0987c, 0xdc6e5c, 0xb04a48);
const FACE_LEFT = 5;

const HEAD_ROWS = [
    "   sssssss   ",
    "  sssssssss  ",
    " sssssssssss ",
    " sssssssssss ",
    "sssssssssssss",
    "sssssssssssss",
    "sssssssssssss",
    "sssssssssssss",
    " ssssssssssss",
    " sssssssssss ",
    "  sssssssss  ",
    "    sssss    ",
];

const FACES: Readonly<Record<Mood, readonly string[]>> = {
    calm: [
        "bb   b ",
        "oe   oe",
        "ee   ee",
        "ee n ee",
        "c  n  c",
        "       ",
        "  mmm  ",
    ],
    blink: [
        "bb   b ",
        "       ",
        "       ",
        "ee n ee",
        "c  n  c",
        "       ",
        "  mmm  ",
    ],
    happy: [
        "bb   bb",
        "       ",
        " e   e ",
        "e e e e",
        "c  n  c",
        " mmmmm ",
        "  mtm  ",
    ],
    impatient: [
        "bbb bbb",
        "       ",
        "eee eee",
        "ee n ee",
        "   n   ",
        "       ",
        "  mmmm ",
    ],
    sad: [
        " bb b  ",
        "b    bb",
        "ee   ee",
        "ee n ee",
        "   n   ",
        "  mmm  ",
        " m   m ",
    ],
    angry: [
        "bb   bb",
        " bb bb ",
        "oe   eo",
        "ee n ee",
        "       ",
        " mmmmm ",
        " mtttm ",
    ],
};

export interface FaceInks {
    readonly skin: Ink;
    readonly brow: Ink;
    readonly cheek: Ink;
}

export function drawHead(canvas: Canvas, left: number, top: number, mood: Mood, {skin, brow, cheek}: FaceInks): void {
    const face = mood === Mood.Angry ? FLUSHED : skin;
    const palette: Palette = {s: face, e: EYE, o: EYE_SHINE, m: MOUTH, t: TEETH, b: brow, c: cheek, n: flat(face.ramp[2])};
    canvas.layer(layer => layer.stamp(HEAD_ROWS, left, top, palette));
    canvas.detail(layer => layer.stamp(FACES[mood], left + FACE_LEFT, top + 3, palette));
}

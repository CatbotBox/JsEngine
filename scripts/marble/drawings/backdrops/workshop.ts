import type {HexColor, Part} from "../picture";
import {box, disc, polygon, stroke} from "../shapes";
import type {Point} from "../shapes";
import {filled, PICTURE_FRAME, shadowed} from "./backdropScene";
import type {BackdropScene} from "./backdropScene";

const TABLE: HexColor = "#141a30";
const PLANK: HexColor = "#181f38";
const SEAM: HexColor = "#0e1324";
const SHADOW: HexColor = "#0b0f1d";
const BLUE: HexColor = "#26365e";
const PALE_BLUE: HexColor = "#354b7a";
const WOOD: HexColor = "#46332e";
const PALE_WOOD: HexColor = "#5c463a";
const RED: HexColor = "#55293a";
const PALE_RED: HexColor = "#70384a";
const MINT: HexColor = "#26504f";

const PLANK_HEIGHT = 39;
const PLANK_JOINTS: readonly number[] = [80, 174, 30, 138];
const BLOCK_FRAME = 4;

const PLANKS: readonly Part[] = PLANK_JOINTS.flatMap((joint, index): Part[] => {
    const {left, width} = PICTURE_FRAME, top = PICTURE_FRAME.top + index * PLANK_HEIGHT;
    return [
        [box(left, top, width, PLANK_HEIGHT), index % 2 === 0 ? TABLE : PLANK],
        [box(left, top, width, 1), SEAM],
        [box(joint, top, 1, PLANK_HEIGHT), SEAM],
    ];
});

function block(left: number, top: number, size: number, frame: HexColor, face: HexColor, letter: readonly Part[]): readonly Part[] {
    const inner = size - 2 * BLOCK_FRAME;
    return [
        ...shadowed(SHADOW, [[box(left, top, size, size, 3), frame]]),
        [box(left + BLOCK_FRAME, top + BLOCK_FRAME, inner, inner, 2), face],
        ...letter,
    ];
}

function letterM(left: number, top: number): readonly Part[] {
    const corners: Point[] = [[left, top + 14], [left, top], [left + 6, top + 8], [left + 12, top], [left + 12, top + 14]];
    return [[stroke(3, ...corners), WOOD]];
}

function glassBall(x: number, y: number, radius: number): readonly Part[] {
    return [
        ...shadowed(SHADOW, [[disc(x, y, radius), BLUE]]),
        [disc(x + radius * 0.35, y - radius * 0.4, radius * 0.25), PALE_BLUE],
    ];
}

const PENCIL: readonly Part[] = [
    ...shadowed(SHADOW, [
        [polygon([-30, 38.5], [36, 13.5], [39, 21.5], [-27, 46.5]), RED],
        [polygon([36, 13.5], [51, 12.5], [39, 21.5]), PALE_WOOD],
    ]),
    [polygon([-29, 41.2], [37, 16.2], [38, 18.8], [-28, 43.8]), PALE_RED],
];

function wheel(x: number, y: number): readonly Part[] {
    return [[disc(x, y, 5.5), BLUE], [disc(x, y, 2), PALE_BLUE]];
}

const TRAIN: readonly Part[] = [
    ...shadowed(SHADOW, [
        [box(206, 60, 15, 20, 1), RED],
        [box(220, 66, 28, 14, 5), RED],
        [box(236, 57, 6, 10, 1), RED],
        [box(203, 57, 20, 4, 1), PALE_RED],
        [box(203, 78, 48, 4, 1), WOOD],
        ...wheel(211, 85),
        ...wheel(227, 85),
        ...wheel(243, 85),
    ]),
    [box(209, 63, 9, 8, 1), BLUE],
    [stroke(1.6, [225, 69], [243, 69]), PALE_RED],
];

const SPOOL: readonly Part[] = [
    ...shadowed(SHADOW, [[disc(230, 120, 19), WOOD]]),
    [disc(230, 120, 16), MINT],
    [disc(230, 120, 10), WOOD],
    [disc(230, 120, 5), SHADOW],
];

export const WORKSHOP: BackdropScene = {
    name: "world1",
    parts: [
        filled(TABLE),
        ...PLANKS,
        ...PENCIL,
        ...block(8, 54, 36, WOOD, PALE_WOOD, letterM(20, 65)),
        ...glassBall(20, 120, 11),
        ...glassBall(44, 132, 7),
        ...block(216, 6, 32, BLUE, PALE_BLUE, [[disc(232, 22, 8), BLUE], [disc(232, 22, 5), PALE_BLUE]]),
        ...TRAIN,
        ...SPOOL,
        ...block(-38, 82, 32, BLUE, PALE_BLUE, []),
        ...glassBall(278, 36, 10),
    ],
};

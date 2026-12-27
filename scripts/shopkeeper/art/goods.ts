import {Canvas} from "./canvas";
import type {Point} from "./canvas";
import {flat, shaded} from "./ink";
import {BRASS, IRON, LEAF, PAPER, SHINE, STEEL, TWINE} from "./materials";
import type {StillArt} from "./still";

export const GOOD_WIDTH_PX = 10;
export const GOOD_HEIGHT_PX = 12;
const SWORD_HEIGHT_PX = 22;
const INSET_PX = 1;

const POTION = shaded("#ff86a8", "#dc3c70", "#941f50");
const GLASS = shaded("#f4ecf4", "#ccb8cc", "#94809c");
const CORK = shaded("#e0b888", "#b88858", "#805a38");
const CRUST = shaded("#f8cc78", "#d8963c", "#9a5c24");
const CRUMB = flat("#fce8b4");
const FLAME = shaded("#fff8d0", "#ffd84c", "#f09a2c");
const COVER = shaded("#ae78e8", "#7a44b0", "#4c2878");

function good(name: string, draw: (canvas: Canvas) => void): StillArt {
    return {name, picture: () => {
        const canvas = new Canvas(GOOD_WIDTH_PX, GOOD_HEIGHT_PX);
        draw(canvas);
        return canvas.outline();
    }};
}

const ROPE_TWISTS: readonly Point[] = [[4, 2], [7, 2], [2, 4], [8, 5], [1, 6], [7, 7], [3, 8], [5, 9], [3, 6], [6, 3]];

function coil(canvas: Canvas): void {
    canvas.detail(layer => layer.stamp([
        "  oooo  ",
        " oooooo ",
        "ooo  ooo",
        "oo    oo",
        "oo    oo",
        "ooo  ooo",
        " oooooo ",
        "  oooo o",
        "      oo",
    ], INSET_PX, INSET_PX, {o: TWINE}));
    canvas.detail(layer => ROPE_TWISTS.forEach(([x, y]) => layer.put(x, y, flat("#8c6c48"))));
    canvas.detail(layer => layer.stamp(["rr", "rr", "rr"], 4, 1, {r: flat("#b03c2e")}));
}

export const GOODS: readonly StillArt[] = [
    good("potion", canvas => canvas
        .detail(layer => layer.stamp([
            "   kk   ",
            "  gggg  ",
            "   gg   ",
            "  gppg  ",
            " pppppp ",
            "pppppppp",
            "pppppppp",
            "pppppppp",
            " pppppp ",
        ], INSET_PX, INSET_PX, {k: CORK, g: GLASS, p: POTION}))
        .detail(layer => layer.put(3, 6, SHINE).put(2, 7, SHINE).put(6, 8, flat("#ff9cbc")))),
    good("bread", canvas => canvas
        .detail(layer => layer.stamp([
            "  bbbb  ",
            " bbbbbb ",
            "bbbbbbbb",
            "bbbbbbbb",
            "bbbbbbbb",
            " bbbbbb ",
        ], INSET_PX, 4, {b: CRUST}))
        .detail(layer => layer.stamp(["  c  c ", " c  c  "], INSET_PX, 5, {c: CRUMB}))),
    good("rope", coil),
    good("lantern", canvas => canvas
        .detail(layer => layer.stamp([
            "  kkkk  ",
            " k    k ",
            "  kkkk  ",
            " kkkkkk ",
            " kffffk ",
            " kffffk ",
            " kffffk ",
            " kkkkkk ",
            "kkkkkkkk",
        ], INSET_PX, INSET_PX, {k: IRON, f: FLAME}))
        .detail(layer => layer.rect(4, 6, 2, 2, SHINE))),
    good("herbs", canvas => canvas
        .detail(layer => layer.stamp([
            " l l  l ",
            "llll lll",
            " llllll ",
            "llllllll",
            " llllll ",
            "  tttt  ",
            "   ll   ",
            "  llll  ",
            "  l  l  ",
        ], INSET_PX, INSET_PX, {l: LEAF, t: TWINE}))
        .detail(layer => layer.put(3, 2, flat("#f0a8d0")).put(7, 4, flat("#f0a8d0")).put(5, 3, flat("#d8f4a0")))),
    good("spellbook", canvas => canvas
        .detail(layer => layer.stamp([
            " cccccc ",
            "ccccccc ",
            "cccccccw",
            "cccccccw",
            "cccccccw",
            "cccccccw",
            "cccccccw",
            "ccccccc ",
            " wwwwww ",
        ], INSET_PX, INSET_PX, {c: COVER, w: PAPER}))
        .detail(layer => layer.stamp(["  g  ", " ggg ", "  g  "], 2, 4, {g: BRASS}).put(2, 2, flat("#f0c04a")).put(7, 2, flat("#f0c04a")))),
];

export const SWORD: StillArt = {
    name: "sword",
    picture: () => new Canvas(GOOD_WIDTH_PX, SWORD_HEIGHT_PX)
        .layer(layer => layer.rect(4, 7, 3, 14, STEEL))
        .detail(layer => layer.rect(5, 8, 1, 12, flat("#8c9aac")))
        .layer(layer => layer.rect(4, 3, 3, 4, shaded("#9a6038", "#744028", "#4c281c")))
        .layer(layer => layer.stamp(["g     g", "ggggggg"], 2, 6, {g: BRASS}))
        .layer(layer => layer.stamp([" g ", "ggg"], 4, 1, {g: BRASS}))
        .outline(),
};

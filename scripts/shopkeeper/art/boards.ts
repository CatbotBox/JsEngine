import {Canvas} from "./canvas";
import type {Layer} from "./canvas";
import {flat, shaded} from "./ink";
import type {Ink, Palette} from "./ink";
import {BRASS, IRON, OAK} from "./materials";
import type {StillArt} from "./still";

const TILE_PX = 24;
const PANEL_CORNER_PX = 9;
const NOTE_CORNER_PX = 6;
const BEAM_CORNER_PX = 2;
const EDGE = flat("#1c100e");
const FRAME_LIGHT = flat("#b8804a");
const FRAME_BASE = flat("#8e5c34");
const FRAME_DARK = flat("#5e3a24");
const WALNUT = flat("#2a1c17");
const WALNUT_SHADE = flat("#1f1411");
const PAPER_FILL = flat("#ecdcb4");
const PAPER_LIGHT = flat("#f8ecca");
const PAPER_DARK = flat("#caac74");
const BEAM_LIGHT = flat("#9a683e");
const BEAM_BASE = flat("#6e4529");
const BEAM_DARK = flat("#4a2c1c");
const SLATE_BASE = flat("#241814");
const SLATE_DARK = flat("#150d0b");

function ringed(layer: Layer, sizePx: number, rings: readonly (readonly [topLeft: Ink, bottomRight: Ink])[]): void {
    rings.forEach(([topLeft, bottomRight], inset) => {
        const lengthPx = sizePx - inset * 2, far = sizePx - 1 - inset;
        layer.rect(inset, far, lengthPx, 1, bottomRight).rect(far, inset, 1, lengthPx, bottomRight).rect(inset, inset, lengthPx, 1, topLeft).rect(inset, inset, 1, lengthPx, topLeft);
    });
}

function middle(layer: Layer, sizePx: number, edgePx: number): void {
    layer.rect(edgePx, edgePx, sizePx - edgePx * 2, sizePx - edgePx * 2, WALNUT);
}

const BRACKET_ROWS = [
    "eeeeeeee",
    "ehhhhhhe",
    "ehbbbbde",
    "ehbwbeee",
    "ehbbde  ",
    "ehbeee  ",
    "ehde    ",
    "eeee    ",
];
const BRACKET: Palette = {e: EDGE, h: flat("#ffe48c"), b: flat("#e0aa40"), d: flat("#a87428"), w: flat("#fff8dc")};

function brackets(layer: Layer, sizePx: number): void {
    BRACKET_ROWS.forEach((row, y) => [...row].forEach((char, x) => {
        const ink = BRACKET[char];
        if (ink === undefined) return;
        for (const column of [x, sizePx - 1 - x]) for (const line of [y, sizePx - 1 - y]) layer.put(column, line, ink);
    }));
}

function panel(): Canvas {
    const sizePx = TILE_PX + PANEL_CORNER_PX * 2;
    return new Canvas(sizePx, sizePx).detail(layer => {
        layer.rect(0, 0, sizePx, sizePx, WALNUT);
        ringed(layer, sizePx, [[EDGE, EDGE], [FRAME_LIGHT, FRAME_BASE], [FRAME_BASE, FRAME_DARK], [EDGE, EDGE], [WALNUT_SHADE, WALNUT]]);
        brackets(layer, sizePx);
    }).cut(layer => middle(layer, sizePx, PANEL_CORNER_PX));
}

function note(): Canvas {
    const sizePx = TILE_PX + NOTE_CORNER_PX * 2, far = sizePx - 1;
    return new Canvas(sizePx, sizePx).detail(layer => {
        layer.rect(0, 0, sizePx, sizePx, PAPER_FILL);
        ringed(layer, sizePx, [[EDGE, EDGE], [PAPER_LIGHT, PAPER_DARK]]);
        for (const x of [1, far - 1]) for (const y of [1, far - 1]) layer.put(x, y, EDGE);
        for (const x of [3, far - 4]) layer.rect(x, 2, 2, 2, flat("#c0483c")).put(x, 2, flat("#f08a70")).put(x + 1, 4, PAPER_DARK);
    }).cut(layer => middle(layer, sizePx, NOTE_CORNER_PX));
}

function beam(): Canvas {
    const sizePx = TILE_PX + BEAM_CORNER_PX * 2;
    return new Canvas(sizePx, sizePx).detail(layer => {
        layer.rect(0, 0, sizePx, sizePx, BEAM_BASE);
        layer.rect(0, 0, sizePx, 1, BEAM_LIGHT).rect(0, sizePx - 1, sizePx, 1, BEAM_DARK);
    }).cut(layer => middle(layer, sizePx, BEAM_CORNER_PX));
}

function slate(): Canvas {
    const sizePx = TILE_PX + BEAM_CORNER_PX * 2;
    return new Canvas(sizePx, sizePx).detail(layer => layer.rect(0, 0, sizePx, sizePx, SLATE_BASE).rect(0, 0, sizePx, 1, SLATE_DARK).rect(0, sizePx - 1, sizePx, 1, SLATE_DARK)).cut(layer => middle(layer, sizePx, BEAM_CORNER_PX));
}

const LETTERS: Readonly<Record<string, readonly string[]>> = {
    S: [" ####### ", "#########", "###   ###", "###      ", "######## ", " ########", "      ###", "###   ###", "#########", " ####### "],
    H: ["###   ###", "###   ###", "###   ###", "###   ###", "#########", "#########", "###   ###", "###   ###", "###   ###", "###   ###"],
    O: [" ####### ", "#########", "###   ###", "###   ###", "###   ###", "###   ###", "###   ###", "###   ###", "#########", " ####### "],
    P: ["######## ", "#########", "###   ###", "###   ###", "#########", "######## ", "###      ", "###      ", "###      ", "###      "],
    K: ["###   ###", "###  ### ", "### ###  ", "######   ", "#####    ", "######   ", "### ###  ", "###  ### ", "###   ###", "###   ###"],
    E: ["#########", "#########", "###      ", "###      ", "#######  ", "#######  ", "###      ", "###      ", "#########", "#########"],
    R: ["######## ", "#########", "###   ###", "###   ###", "#########", "######## ", "### ###  ", "###  ### ", "###   ###", "###   ###"],
};
const LOGO = "SHOPKEEPER";
const LETTER_STEP_PX = 11;
const LETTER_TOP_PX = 4;
const LOGO_MARGIN_PX = 12;
const LOGO_WIDTH_PX = LOGO.length * LETTER_STEP_PX + LOGO_MARGIN_PX * 2 - 2;
const LOGO_HEIGHT_PX = 19;
const GILT = shaded("#fff0a8", "#f4c452", "#c07c2c");
const CHAIN_X_PX = 14;

function logo(): Canvas {
    const canvas = new Canvas(LOGO_WIDTH_PX, LOGO_HEIGHT_PX);
    canvas.layer(layer => [CHAIN_X_PX, LOGO_WIDTH_PX - CHAIN_X_PX - 2].forEach(x => layer.rect(x, 0, 2, 2, IRON)));
    canvas.layer(layer => layer.rect(2, 1, LOGO_WIDTH_PX - 4, 16, OAK).rect(1, 3, LOGO_WIDTH_PX - 2, 12, OAK));
    canvas.detail(layer => layer.rect(4, 3, LOGO_WIDTH_PX - 8, 12, flat("#4a2c1e")).rect(4, 3, LOGO_WIDTH_PX - 8, 1, flat("#36201a")).rect(4, 14, LOGO_WIDTH_PX - 8, 1, flat("#5e3a26")));
    canvas.detail(layer => [4, LOGO_WIDTH_PX - 6].forEach(x => layer.rect(x, 8, 2, 2, BRASS)));
    canvas.layer(layer => [...LOGO].forEach((letter, index) => layer.stamp(LETTERS[letter], LOGO_MARGIN_PX + index * LETTER_STEP_PX, LETTER_TOP_PX, {"#": GILT})));
    return canvas.outline();
}

export const BOARDS: readonly StillArt[] = [
    {name: "boardPanel", picture: panel},
    {name: "boardNote", picture: note},
    {name: "boardBeam", picture: beam},
    {name: "boardSlate", picture: slate},
    {name: "logo", picture: logo},
];

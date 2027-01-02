import {Canvas} from "../../shopkeeper/art/canvas";
import type {Picture, Point} from "../../shopkeeper/art/canvas";
import {flat, shaded} from "../../shopkeeper/art/ink";
import type {Ink} from "../../shopkeeper/art/ink";
import {BRASS, DARK_STEEL, HOLE, RED_PAINT, STEEL} from "./palette";

const WOOD: Ink = shaded("#c9a06a", "#98703f", "#6b4a28");
const RUST: Ink = shaded("#e08a52", "#b35c30", "#7a3a22");
const COPPER: Ink = shaded("#ffc08a", "#d9834a", "#9a5228");
const WHITE: Ink = flat("#ffffff");
const SOFT_WHITE: Ink = flat("#ffffff", 150);
const SHADOW: Ink = flat("#20141a", 90);
const FULL_TURN = 2 * Math.PI;
const RING_PX = 48;
const RING_WIDTH_PX = 2;
const GLINT_PX = 22;

export function pick(): Picture {
    return new Canvas(22, 26)
        .layer(layer => layer.limb([[11, 5], [11, 24]], 3, WOOD))
        .layer(layer => layer.polygon([[1, 9], [5, 4], [11, 2], [17, 4], [21, 9], [17, 7], [11, 6], [5, 7]], STEEL))
        .layer(layer => layer.rect(9, 2, 5, 5, DARK_STEEL))
        .outline();
}

export function wrench(): Picture {
    return new Canvas(18, 26)
        .layer(layer => layer.limb([[9, 9], [9, 23]], 4, STEEL))
        .layer(layer => layer.ellipse(9, 7, 6.5, 6, STEEL))
        .cut(layer => layer.rect(7, 0, 4, 7, HOLE))
        .layer(layer => layer.rect(7, 17, 5, 6, RED_PAINT))
        .outline();
}

export function toolRack(): Picture {
    return new Canvas(64, 46)
        .beneath(layer => layer.ellipse(32, 41, 30, 4, SHADOW))
        .layer(layer => layer.rect(4, 6, 5, 36, WOOD).rect(55, 6, 5, 36, WOOD))
        .layer(layer => layer.rect(2, 8, 60, 20, WOOD))
        .layer(layer => layer.rect(4, 13, 56, 2, DARK_STEEL))
        .layer(layer => layer.rect(0, 4, 64, 5, BRASS))
        .outline();
}

interface Junk {
    readonly ink: Ink;
    readonly points: readonly Point[];
    readonly thickness: number;
}

const FIRST_JUNK: readonly Junk[] = [
    {ink: DARK_STEEL, points: [[8, 36], [26, 20]], thickness: 9},
    {ink: RUST, points: [[20, 38], [44, 22]], thickness: 10},
    {ink: STEEL, points: [[34, 40], [52, 34]], thickness: 9},
    {ink: RUST, points: [[10, 42], [30, 40]], thickness: 8},
    {ink: COPPER, points: [[26, 14], [32, 28]], thickness: 5},
];
const SECOND_JUNK: readonly Junk[] = [
    {ink: RUST, points: [[10, 34], [28, 24]], thickness: 11},
    {ink: STEEL, points: [[24, 18], [46, 30]], thickness: 8},
    {ink: DARK_STEEL, points: [[16, 42], [48, 40]], thickness: 9},
    {ink: BRASS, points: [[36, 16], [42, 34]], thickness: 5},
    {ink: RUST, points: [[40, 42], [54, 38]], thickness: 7},
];

function heap(junk: readonly Junk[], wheelX: number): Picture {
    const canvas = new Canvas(64, 52)
        .layer(layer => layer.polygon([[4, 46], [12, 30], [24, 20], [38, 18], [52, 30], [60, 46], [32, 50]], RUST));
    for (const {ink, points, thickness} of junk) canvas.layer(layer => layer.limb(points, thickness, ink));
    return canvas
        .layer(layer => layer.ellipse(wheelX, 32, 9, 9, STEEL))
        .layer(layer => layer.ellipse(wheelX, 32, 5, 5, DARK_STEEL))
        .layer(layer => layer.ellipse(wheelX, 32, 2, 2, BRASS))
        .detail(layer => layer.rect(14, 40, 2, 2, HOLE).rect(30, 44, 2, 2, HOLE).rect(46, 41, 2, 2, HOLE).rect(38, 26, 2, 2, HOLE))
        .outline()
        .beneath(layer => layer.ellipse(32, 47, 31, 5, SHADOW));
}

export function scrapHeaps(): readonly Picture[] {
    return [heap(FIRST_JUNK, 42), heap(SECOND_JUNK, 20)];
}

export function pipePiece(): Picture {
    return new Canvas(26, 18)
        .layer(layer => layer.limb([[5, 12], [14, 12], [20, 5]], 7, COPPER))
        .layer(layer => layer.rect(1, 7, 4, 10, BRASS))
        .layer(layer => layer.limb([[17, 2], [24, 8]], 4, BRASS))
        .outline();
}

export function pipeIcon(): Picture {
    return new Canvas(16, 12)
        .layer(layer => layer.limb([[3, 6], [13, 6]], 5, COPPER))
        .layer(layer => layer.rect(1, 2, 3, 8, BRASS).rect(12, 2, 3, 8, BRASS))
        .outline();
}

export function scrapIcon(): Picture {
    return new Canvas(14, 12)
        .layer(layer => layer.polygon([[1, 9], [3, 3], [8, 1], [12, 5], [12, 10], [6, 11]], STEEL))
        .detail(layer => layer.rect(5, 5, 2, 2, HOLE).rect(9, 7, 1, 1, HOLE))
        .outline();
}

export function glint(): Picture {
    const middle = GLINT_PX / 2, ray = (x: number, y: number): boolean => Math.abs(x - middle) * Math.abs(y - middle) * 1.4 + Math.hypot(x - middle, y - middle) * 0.55 < middle * 0.5;
    return new Canvas(GLINT_PX, GLINT_PX).detail(layer => layer.fill(ray, WHITE)).beneath(layer => layer.ellipse(middle, middle, middle * 0.6, middle * 0.6, SOFT_WHITE));
}

export function glintRing(): Picture {
    const middle = RING_PX / 2;
    return new Canvas(RING_PX, RING_PX).detail(layer => layer.fill((x, y) => Math.abs(Math.hypot(x - middle, y - middle) - middle * 0.5) <= RING_WIDTH_PX / 2, WHITE));
}

export function spark(): Picture {
    return new Canvas(9, 3).detail(layer => layer.rect(0, 1, 9, 1, WHITE).rect(3, 0, 5, 3, WHITE));
}

export function chip(): Picture {
    return new Canvas(5, 4).detail(layer => layer.polygon([[0, 3], [1, 0], [4, 0], [5, 3], [2, 4]], WHITE));
}

export function dust(): Picture {
    return new Canvas(10, 10).detail(layer => layer.fill((x, y) => Math.hypot(x - 5, y - 5) < 4.5 + 0.5 * Math.cos(Math.atan2(y - 5, x - 5) / FULL_TURN * 5 * FULL_TURN), SOFT_WHITE));
}

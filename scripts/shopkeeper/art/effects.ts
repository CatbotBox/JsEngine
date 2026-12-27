import {Canvas} from "./canvas";
import type {Picture} from "./canvas";
import {flat, shaded} from "./ink";
import type {Ink, Palette} from "./ink";
import {BRASS, SHINE} from "./materials";
import type {StillArt} from "./still";

export interface EffectArt {
    readonly name: string;
    readonly clips: readonly EffectClip[];
}

export interface EffectClip {
    readonly name: string;
    readonly frameMs: number;
    readonly loop: "Once" | "Loop";
    readonly pictures: readonly (() => Picture)[];
}

const BUBBLE_WIDTH_PX = 28;
const BUBBLE_HEIGHT_PX = 26;
const CREAM = shaded("#fffcf2", "#f4ead8", "#d8c4aa");
const ALARM = shaded("#ffe890", "#f4c04a", "#c8862c");
const STORM = shaded("#584058", "#3e2a40", "#281a2c");
const SYMBOL: Palette = {
    a: flat("#8a5a2a"), r: flat("#d03a3a"), R: flat("#942232"), k: flat("#3a2230"), g: flat("#2f8a46"), y: flat("#ffd84c"), Y: flat("#e89a30"), b: flat("#4a78c0"), B: flat("#9cc8f0"), w: flat("#ffffff"), p: flat("#f08a98"),
};

function bubble(paper: Ink, symbol: readonly string[], shiftY: number): () => Picture {
    return () => {
        const canvas = new Canvas(BUBBLE_WIDTH_PX, BUBBLE_HEIGHT_PX), width = Math.max(...symbol.map(row => row.length));
        canvas.detail(layer => layer.fill((x, y) => {
            const outX = Math.max(0, Math.abs(x - 14) - 8), outY = Math.max(0, Math.abs(y - 11) - 5);
            return Math.hypot(outX, outY) <= 5;
        }, paper).polygon([[15, 19], [22, 19], [23, 25]], paper));
        canvas.detail(layer => layer.stamp(symbol, Math.round((BUBBLE_WIDTH_PX - width) / 2), Math.round(11 - symbol.length / 2) + shiftY, SYMBOL));
        return canvas.outline();
    };
}

const DOTS_LOW = ["           ", "aaa aaa aaa", "aaa aaa aaa", "aaa aaa aaa"];
const DOTS_HIGH = ["    aaa    ", "aaa aaa aaa", "aaa aaa aaa", "aaa     aaa"];
const CROSS = ["rr     rr", "rrr   rrr", " rrr rrr ", "  rrrrr  ", "   rrr   ", "  rrrrr  ", " rrr rrr ", "rrr   rrr", "RR     RR"];
const EXCLAMATION = ["rrrr", "rrrr", "rrrr", " rr ", " rr ", " rr ", "    ", " rr ", "rrrr", " RR "];
const SMILE = ["  yyyyyyy  ", " yyyyyyyyy ", "yyykyyykyyy", "yykykykykyy", "yyyyyyyyyyy", "ypyyyyyyypy", "yykkkkkkkyy", " yykwwwkyy ", " YYYkkkYYY ", "  YYYYYYY  "];
const GRIN = ["  yyyyyyy  ", " yyyyyyyyy ", "yykkyyykkyy", "yykkyyykkyy", "yykkyyykkyy", "ypyyyyyyypy", "yyykkkkkyyy", " yyykkkyyy ", " YYYYYYYYY ", "  YYYYYYY  "];
const FROWN = ["  BBBBBBB  ", " BBBBBBBBB ", "BBkBBBBBkBB", "BBkBBBBBkBB", "BBkBBBBBkwB", "BBBBBBBBwwB", "BBBkkkkkwwB", " BkBBBBBkB ", " bbbbbbbbb ", "  bbbbbbb  "];
const TEARFUL = ["  BBBBBBB  ", " BBBBBBBBB ", "BBkBBBBBkBB", "BBkBBBBBkBB", "BBkBBBBBkBB", "BBBBBBBBBwB", "BBBkkkkkBww", " BkBBBBBkww", " bbbbbbbbb ", "  bbbbbbb  "];
const BOLT = ["    yyyy", "   yyyy ", "  yyyy  ", " yyyyyyy", "   yyyy ", "  yyy   ", "  yy    ", " YY     ", " Y      "];

export const EMOTES: EffectArt = {
    name: "emotes",
    clips: [
        {name: "close", frameMs: 300, loop: "Loop", pictures: [bubble(CREAM, DOTS_LOW, 0), bubble(CREAM, DOTS_HIGH, 0)]},
        {name: "steep", frameMs: 200, loop: "Loop", pictures: [bubble(CREAM, CROSS, 0), bubble(CREAM, CROSS, -1)]},
        {name: "lastChance", frameMs: 320, loop: "Loop", pictures: [bubble(CREAM, EXCLAMATION, 0), bubble(ALARM, EXCLAMATION, -1)]},
        {name: "happy", frameMs: 260, loop: "Loop", pictures: [bubble(CREAM, SMILE, 0), bubble(CREAM, GRIN, 0)]},
        {name: "sad", frameMs: 420, loop: "Loop", pictures: [bubble(CREAM, FROWN, 0), bubble(CREAM, TEARFUL, 0)]},
        {name: "stormed", frameMs: 110, loop: "Loop", pictures: [bubble(STORM, BOLT, 0), bubble(STORM, BOLT, -1)]},
    ],
};

const DUST = shaded("#f0e0c4", "#d4bc98", "#a88c6c");
const DUST_FRAMES = [
    [[14, 9, 2.4], [18, 9, 1.8]], [[11, 8.5, 2.8], [20, 8.5, 2.4], [16, 9, 2]], [[8, 8, 2.4], [23, 8, 2.2], [15, 8, 1.6]], [[5, 7, 1.5], [26, 7, 1.4]],
] as const;
const SPARKLE_FRAMES = [
    ["         ", "         ", "         ", "    y    ", "   ywy   ", "    y    "],
    ["         ", "    y    ", "    y    ", "    w    ", " yywwwyy ", "    w    ", "    y    ", "    y    "],
    ["    y    ", "  y   y  ", "         ", "    w    ", "y  w w  y", "    w    ", "         ", "  y   y  ", "    y    "],
] as const;

export const PUFFS: EffectArt = {
    name: "puffs",
    clips: [
        {name: "dust", frameMs: 75, loop: "Once", pictures: DUST_FRAMES.map(clouds => () => {
            const canvas = new Canvas(32, 12);
            canvas.detail(layer => clouds.forEach(([x, y, radius]) => layer.ellipse(x, y, radius, radius, DUST)));
            return canvas;
        })},
        {name: "sparkle", frameMs: 90, loop: "Once", pictures: SPARKLE_FRAMES.map(rows => () => new Canvas(32, 12).detail(layer => layer.stamp(rows, 11, 1, {y: flat("#ffe27a"), w: SHINE})))},
    ],
};

export const COIN: StillArt = {
    name: "coin",
    picture: () => new Canvas(8, 8).detail(layer => layer.stamp([" gggg ", "gggggg", "gggggg", "gggggg", "gggggg", " gggg "], 1, 1, {g: BRASS})).detail(layer => layer.rect(3, 3, 2, 2, flat("#b88430")).put(2, 2, SHINE)).outline(),
};

export const CONFETTI: StillArt = {
    name: "confetti",
    picture: () => new Canvas(3, 3).detail(layer => layer.stamp(["ww ", "www", " dd"], 0, 0, {w: SHINE, d: flat("#c8c8c8")})),
};

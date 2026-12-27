import type {Point} from "../canvas";
import {flat, shaded} from "../ink";
import {STEEL} from "../materials";
import {CENTRE_X, childSized, drawArms, drawFacing, drawGroundShadow, drawLegs, drawTorso, farHandSpot, headPlace, nearHandSpot} from "./body";
import type {ArmLook} from "./body";
import type {PersonArt} from "./customers";
import {drawHead} from "./face";
import {ArmPlace, Holding, Luggage} from "./pose";
import {CRIMSON, DARK_LEATHER, FAIR, GOLD, GREY_HAIR, LEATHER, LENS, LINEN, PARCHMENT, ROSY, SNOW_BEARD, TANNED, WARM_CHEEK} from "./wardrobe";

const FLOUR = shaded("#ffffff", "#f0ece4", "#bcb4b4");
const BRICK_DRESS = shaded("#e88868", "#c4604a", "#883a36");
const CHESTNUT_HAIR = shaded("#9c5a38", "#744028", "#4c281e");
const MARTA_ARMS: ArmLook = {sleeve: BRICK_DRESS, hand: FAIR, shoulderY: 23};

const MARTA: PersonArt = {
    name: "regularMarta",
    draw(canvas, pose) {
        const [left, top] = headPlace(pose, 9), swish = Math.round(pose.sway);
        drawArms(canvas, pose, ArmPlace.BehindBody, MARTA_ARMS);
        drawLegs(canvas, pose, {trousers: LINEN, boots: LEATHER}, 34);
        drawTorso(canvas, pose, [[-6, 20], [6, 20], [10, 25], [12, 31], [11 + swish, 39], [-11 + swish, 39], [-12, 31], [-10, 25]], BRICK_DRESS);
        drawTorso(canvas, pose, [[-3, 21], [6, 21], [6, 27], [10, 30], [9 + swish, 38], [-5 + swish, 38], [-6, 30], [-3, 27]], FLOUR);
        drawArms(canvas, pose, ArmPlace.BeforeBody, MARTA_ARMS);
        drawFacing(canvas, pose, () => {
            canvas.layer(layer => layer.stamp([" hhh", "hhhh", "hhhh", "hhhh", " hhh"], left - 2, top + 3, {h: CHESTNUT_HAIR}));
            drawHead(canvas, left, top, pose.mood, {skin: FAIR, brow: flat("#5a3020"), cheek: flat("#e87c6c")});
            canvas.detail(layer => layer.stamp(["ww", " w"], left + 3, top + 8, {w: FLOUR}));
            canvas.layer(layer => layer.stamp(["hhh", "hhh", "hh ", "h  "], left, top + 2, {h: CHESTNUT_HAIR}));
            canvas.layer(layer => layer.stamp([
                "     wwwwww      ",
                "  wwwwwwwwwwww   ",
                " wwwwwwwwwwwwwww ",
                "wwwwwwwwwwwwwwwww",
                "wwwwwwwwwwwwwwwww",
                " wwwwwwwwwwwwwww ",
                "  bbbbbbbbbbbbb  ",
                "  bbbbbbbbbbbbb  ",
            ], left - 2, top - 6, {w: FLOUR, b: LINEN}));
        });
        drawArms(canvas, pose, ArmPlace.BeforeHead, MARTA_ARMS);
        drawGroundShadow(canvas, 12);
    },
};

const MOSS_WAISTCOAT = shaded("#8aa050", "#647a38", "#425428");
const SLATE_TROUSERS = shaded("#74707c", "#54505e", "#383644");
const PACK_CANVAS = shaded("#b8865a", "#8e623e", "#60402c");
const SPECTACLES = flat("#b4602c");
const TOBIAS_ARMS: ArmLook = {sleeve: LINEN, hand: FAIR};

const TOBIAS: PersonArt = {
    name: "regularTobias",
    draw(canvas, pose) {
        const [left, top] = headPlace(pose, 6), lean = CENTRE_X + pose.leanPx, bob = pose.bobPx;
        canvas.layer(layer => layer.stamp(["ppppppp", "ppppppp", "ppppppp"], lean - 14, 14 + bob, {p: PARCHMENT}));
        canvas.layer(layer => layer.stamp([" kkkkkkk", "kkkkkkkk", "kkkkkkkk", "kkkkkkkk", "llllllll", "kkkggkkk", "kkkkkkkk", "kkkkkkkk", "kkkkkkkk", "kkkkkkkk", " kkkkkkk"], lean - 14, 17 + bob, {k: PACK_CANVAS, l: DARK_LEATHER, g: GOLD}));
        drawArms(canvas, pose, ArmPlace.BehindBody, TOBIAS_ARMS);
        drawLegs(canvas, pose, {trousers: SLATE_TROUSERS, boots: DARK_LEATHER});
        drawTorso(canvas, pose, [[-5, 17], [5, 17], [4, 32], [-4, 32]], MOSS_WAISTCOAT);
        drawTorso(canvas, pose, [[1, 17], [5, 17], [3, 23]], LINEN);
        canvas.detail(layer => layer.rect(lean + 2, 24 + bob, 1, 1, GOLD).rect(lean + 2, 27 + bob, 1, 1, GOLD).rect(lean + 2, 30 + bob, 1, 1, GOLD).limb([[lean - 4, 18 + bob], [lean - 3, 28 + bob]], 1.4, DARK_LEATHER));
        drawArms(canvas, pose, ArmPlace.BeforeBody, TOBIAS_ARMS);
        drawFacing(canvas, pose, () => {
            canvas.layer(layer => layer.stamp(["ff     ", "ffff   ", " ffff  ", "  ffff ", "   fff ", "     kk", "      k"], left - 5, top - 4, {f: FLOUR, k: DARK_LEATHER}));
            drawHead(canvas, left, top, pose.mood, {skin: FAIR, brow: GREY_HAIR, cheek: FAIR});
            canvas.layer(layer => layer.stamp(["   hhh    ", " hhhhhhh  ", "hhhhhhh   ", "hhhhh     ", "hhhh      ", "hhhh      ", "hhhhh     ", "hhhh      ", " hhh      ", " hhh      "], left - 2, top - 1, {h: GREY_HAIR}));
            canvas.detail(layer => layer.stamp([
                "gggg gggg",
                "g  g g  g",
                "g  ggg  g",
                "g  g g  g",
                "gggg gggg",
            ], left + 4, top + 3, {g: SPECTACLES}).put(left + 7, top + 4, LENS).put(left + 12, top + 4, LENS));
            canvas.layer(layer => layer.stamp(["ss ", "sss", "sss"], left + 11, top + 7, {s: FAIR}));
        });
        drawArms(canvas, pose, ArmPlace.BeforeHead, TOBIAS_ARMS);
        drawGroundShadow(canvas, 10);
    },
};

const NAVY_COAT = shaded("#5878b8", "#3a5690", "#263a66");
const NAVY_TROUSERS = shaded("#54586c", "#3c4054", "#282c3c");
const GINGER = shaded("#f0a050", "#cc7430", "#8c4a22");
const LANTERN_GLOW = flat("#ffe880");
const LANTERN_ON_FLOOR: Point = [2, 33];
const LANTERN_REACH: Point = [-3, 0];
const LANTERN_ROWS = [
    " iii ",
    "i   i",
    "iiiii",
    "iyyyi",
    "iywyi",
    "iyyyi",
    "iyyyi",
    "iiiii",
];
const BRAM_ARMS: ArmLook = {sleeve: NAVY_COAT, hand: LEATHER};

const BRAM: PersonArt = {
    name: "regularBram",
    draw(canvas, pose) {
        const [left, top] = headPlace(pose, 8), lean = CENTRE_X + pose.leanPx, bob = pose.bobPx;
        drawArms(canvas, pose, ArmPlace.BehindBody, BRAM_ARMS);
        drawLegs(canvas, pose, {trousers: NAVY_TROUSERS, boots: DARK_LEATHER});
        drawTorso(canvas, pose, [[-8, 18], [8, 18], [9, 26], [8, 36], [-8, 36], [-9, 26]], NAVY_COAT);
        canvas.detail(layer => layer.rect(lean - 8, 30 + bob, 16, 2, flat("#4e3022")).rect(lean + 1, 30 + bob, 3, 2, GOLD).stamp(["g  g", "    ", "g  g", "    ", "g  g"], lean, 22 + bob, {g: GOLD}));
        const [lanternX, lanternY] = pose.luggage === Luggage.SetDown ? LANTERN_ON_FLOOR : nearHandSpot(pose, LANTERN_REACH);
        canvas.layer(layer => layer.stamp(LANTERN_ROWS, lanternX, lanternY, {i: DARK_LEATHER, y: GOLD, w: LANTERN_GLOW}));
        drawArms(canvas, pose, ArmPlace.BeforeBody, BRAM_ARMS);
        canvas.layer(layer => layer.stamp([" ggggg ", "ggggggg", "g g g g"], lean - 10, 18 + bob, {g: GOLD}));
        drawFacing(canvas, pose, () => {
            canvas.layer(layer => layer.stamp(["hhh", "hhh", "hhh", " hh"], left - 1, top + 4, {h: GINGER}));
            drawHead(canvas, left, top, pose.mood, {skin: TANNED, brow: GINGER, cheek: WARM_CHEEK});
            canvas.layer(layer => layer.stamp(["hhh", "hhh", "hh ", "h  "], left, top + 3, {h: GINGER}));
            canvas.layer(layer => layer.stamp([
                "h    hh hh    h",
                "hh hhhhhhhhh hh",
                " hhhhhhhhhhhhh ",
                "  hhhh   hhhh  ",
            ], left + 1, top + 7, {h: GINGER}));
            canvas.layer(layer => layer.stamp([
                "       aaaaaa       ",
                "     aaaaaaaaaa     ",
                "    aaaaaaaaaaaa    ",
                "    aaaaaaaaaaaa    ",
                "    kkkkkkkkkkkk    ",
                " aaaaaaaaaaaaaaaaaa ",
                "aaaaaaaaaaaaaaaaaaaa",
            ], left - 3, top - 5, {a: STEEL, k: NAVY_COAT}));
        });
        drawArms(canvas, pose, ArmPlace.BeforeHead, BRAM_ARMS);
        drawGroundShadow(canvas, 11);
    },
};

const PIP_HAIR = shaded("#7c5a44", "#583c30", "#382420");
const PIP_JUMPER = shaded("#9ccc60", "#6c9c40", "#466a30");
const PIP_BREECHES = shaded("#8c6c58", "#6a4e40", "#48342c");
const SCARF_RED = shaded("#f06050", "#cc3c38", "#8c2430");
const SCARF_CREAM = shaded("#fff4d8", "#f0dcb4", "#c0a07c");
const FRECKLE = flat("#b8683c");
const PIP_ARMS: ArmLook = {sleeve: PIP_JUMPER, hand: FAIR, shoulderY: 30};

const PIP: PersonArt = {
    name: "regularPip",
    draw(canvas, pose) {
        const [left, top] = headPlace({...pose, headDropPx: pose.headDropPx * 0.5}, 16), lean = CENTRE_X + pose.leanPx, bob = pose.bobPx, small = childSized(pose), flutter = Math.round(pose.sway * 1.5);
        drawArms(canvas, small, ArmPlace.BehindBody, PIP_ARMS);
        drawLegs(canvas, small, {trousers: PIP_BREECHES, boots: LEATHER}, 35);
        drawTorso(canvas, pose, [[-5, 26], [5, 26], [6, 37], [-6, 37]], PIP_JUMPER);
        drawArms(canvas, small, ArmPlace.BeforeBody, PIP_ARMS);
        canvas.layer(layer => layer.stamp(["  rrrr", " rrrr ", " cccc ", "cccc  ", "rrrr  ", "rrrr  ", "cccc  ", "cccc  ", "rrrr  ", "r r r "], lean - 13 - flutter, 27 + bob, {r: SCARF_RED, c: SCARF_CREAM}));
        drawFacing(canvas, pose, () => {
            drawHead(canvas, left, top, pose.mood, {skin: FAIR, brow: PIP_HAIR, cheek: ROSY});
            canvas.detail(layer => [[4, 7], [6, 8], [10, 8], [12, 7]].forEach(([x, y]) => layer.put(left + x, top + y, FRECKLE)));
            canvas.layer(layer => layer.stamp([
                "   h     hh   h   ",
                "   hh h hhh hh    ",
                "h  hhhhhhhhhhh hh ",
                " hhhhhhhhhhhhhhh  ",
                "  hhhhhhhhhhhhhhh ",
                " hhhhhhhhhhhhhhhhh",
                "hhhhhhhhhhhh hhh h",
                "  hhhhhhh hh  hh  ",
                " hhhhhh    h   h  ",
                "hhhhhh            ",
                "  hhhhh           ",
                " hh hh            ",
                "h   h             ",
            ], left - 3, top - 6, {h: PIP_HAIR}));
        });
        canvas.layer(layer => layer.stamp([" rrrcccrrrccc ", "rrrcccrrrcccrr", "rrrcccrrrcccrr", " rrcccrrrcccr "], left, top + 10, {r: SCARF_RED, c: SCARF_CREAM}));
        drawArms(canvas, small, ArmPlace.BeforeHead, PIP_ARMS);
        drawGroundShadow(canvas, 8);
    },
};

const NIGHT_CLOAK = shaded("#5c7088", "#3c4c60", "#263242");
const SABLE_LEATHER = shaded("#6c5650", "#4e3c3a", "#342828");
const PALE_HAIR = shaded("#ffffff", "#dce0e8", "#9ca4b4");
const PATCH = flat("#18121a");
const SCAR = flat("#8a4038");
const SABLE_ARMS: ArmLook = {sleeve: NIGHT_CLOAK, hand: SABLE_LEATHER};

const SABLE: PersonArt = {
    name: "regularSable",
    draw(canvas, pose) {
        const [left, top] = headPlace(pose, 7), lean = CENTRE_X + pose.leanPx, bob = pose.bobPx, swish = Math.round(pose.sway * 2);
        drawArms(canvas, pose, ArmPlace.BehindBody, SABLE_ARMS);
        drawLegs(canvas, pose, {trousers: SABLE_LEATHER, boots: DARK_LEATHER});
        drawTorso(canvas, pose, [[-5, 18], [6, 18], [6, 34], [-5, 34]], SABLE_LEATHER);
        canvas.detail(layer => layer.rect(lean - 4, 28 + bob, 10, 3, CRIMSON).stamp(["cc", "cc", " c", " c"], lean + 3, 31 + bob, {c: CRIMSON}));
        drawTorso(canvas, pose, [[-7, 18], [2, 18], [-1, 27], [-2 - swish, 40], [-6 - swish, 38], [-9 - swish, 41], [-13 - swish, 39], [-10, 27]], NIGHT_CLOAK);
        drawTorso(canvas, pose, [[4, 18], [7, 18], [9, 27], [11 - swish, 39], [7 - swish, 38], [6, 27]], NIGHT_CLOAK);
        drawArms(canvas, pose, ArmPlace.BeforeBody, SABLE_ARMS);
        drawFacing(canvas, pose, () => {
            drawHead(canvas, left, top, pose.mood, {skin: FAIR, brow: PALE_HAIR, cheek: FAIR});
            canvas.detail(layer => layer.stamp(["p       p", " ppppppp ", "ppppp    ", "ppppp    ", "ppppp    ", " ppp     "], left + 3, top + 2, {p: PATCH}).stamp(["s", "s", " s"], left + 11, top + 7, {s: SCAR}));
            canvas.layer(layer => layer.stamp(["     hhh", "   hhhh ", "  hh    "], left + 4, top, {h: PALE_HAIR}));
            canvas.layer(layer => layer.stamp([
                "          nnnnn    ",
                "       nnnnnnnnnn  ",
                "     nnnnnnnnnnnnn ",
                "   nnnnnnnnnnnnnnnn",
                "  nnnnnnnnnnnnnnnnn",
                " nnnnnnnnnn     nnn",
                "nnn nnnnnn        n",
                "nn  nnnnn          ",
                "n   nnnnn          ",
                "    nnnnn          ",
                "    nnnnn          ",
                "    nnnnnn         ",
                "     nnnnnn      n ",
                "     nnnnnnnnnnnnn ",
                "      nnnnnnngnnn  ",
            ], left - 6, top - 3, {n: NIGHT_CLOAK, g: CRIMSON}));
        });
        drawArms(canvas, pose, ArmPlace.BeforeHead, SABLE_ARMS);
        drawGroundShadow(canvas, 11);
    },
};

const RED_HAIR = shaded("#f07848", "#c84828", "#842a22");
const GREEN_DRESS = shaded("#6cc070", "#3e8e4c", "#285e38");
const DARK_BODICE = shaded("#4c6448", "#344a36", "#223226");
const NETTIE_ARMS: ArmLook = {sleeve: LINEN, hand: FAIR, shoulderY: 22};

const NETTIE: PersonArt = {
    name: "regularNettie",
    draw(canvas, pose) {
        const [left, top] = headPlace(pose, 8), lean = CENTRE_X + pose.leanPx, bob = pose.bobPx, swish = Math.round(pose.sway * 1.5);
        drawArms(canvas, pose, ArmPlace.BehindBody, NETTIE_ARMS);
        drawLegs(canvas, pose, {trousers: LINEN, boots: DARK_LEATHER}, 34);
        drawTorso(canvas, pose, [[-4, 28], [4, 28], [8, 32], [11 + swish, 40], [-11 + swish, 40], [-8, 32]], GREEN_DRESS);
        drawTorso(canvas, pose, [[-6, 19], [6, 19], [4, 24], [5, 29], [-5, 29], [-4, 24]], LINEN);
        drawTorso(canvas, pose, [[-5, 23], [5, 23], [4, 25], [5, 30], [-5, 30], [-4, 25]], DARK_BODICE);
        canvas.detail(layer => layer.stamp(["g g", " g ", "g g", " g "], lean, 24 + bob, {g: GOLD}));
        drawArms(canvas, pose, ArmPlace.BeforeBody, NETTIE_ARMS);
        canvas.layer(layer => layer.stamp(["ww  ", "www ", "wwww", "wwww", "rrrr", "wwww"], lean - 8, 19 + bob, {w: FLOUR, r: CRIMSON}));
        drawFacing(canvas, pose, () => {
            canvas.layer(layer => layer.stamp(["  hhhh  ", " hhhhhh ", "hhhhhhhh", "hhhhhhhh", " hhhhhh ", "  gggg  "], left, top - 7, {h: RED_HAIR, g: GREEN_DRESS}));
            drawHead(canvas, left, top, pose.mood, {skin: FAIR, brow: flat("#8c3420"), cheek: ROSY});
            canvas.layer(layer => layer.stamp([
                "    hhhhhh    ",
                "  hhhhhhhhhhh ",
                " hhhhhhhhhhhhh",
                "hhhhhhhhhhhhhh",
                "hhhhhhh  hhhhh",
                "hhhhh       hh",
                "hhhh         h",
                "hhhh          ",
                "hhh           ",
                " hh           ",
                " hh           ",
                "  h           ",
            ], left - 1, top - 2, {h: RED_HAIR}));
            canvas.detail(layer => layer.put(left + 2, top + 9, GOLD).put(left + 2, top + 10, GOLD));
        });
        drawArms(canvas, pose, ArmPlace.BeforeHead, NETTIE_ARMS);
        drawGroundShadow(canvas, 11);
    },
};

const BLUE_ROBE = shaded("#78a0e8", "#4a70c4", "#2e4888");
const HERB = flat("#7cc850");
const ALDO_ARMS: ArmLook = {sleeve: BLUE_ROBE, hand: FAIR, shoulderY: 22};

const ALDO: PersonArt = {
    name: "regularAldo",
    draw(canvas, pose) {
        const [left, top] = headPlace(pose, 8), lean = CENTRE_X + pose.leanPx, bob = pose.bobPx, swish = Math.round(pose.sway * 1.5);
        drawArms(canvas, pose, ArmPlace.BehindBody, ALDO_ARMS);
        drawLegs(canvas, pose, {trousers: BLUE_ROBE, boots: LEATHER}, 34);
        drawTorso(canvas, pose, [[-6, 19], [6, 19], [7, 28], [9 + swish, 40], [-9 + swish, 40], [-7, 28]], BLUE_ROBE);
        canvas.detail(layer => layer.rect(lean - 8 + swish, 38 + bob, 17, 1, GOLD).limb([[lean - 5, 20 + bob], [lean + 6, 31 + bob]], 1.6, DARK_LEATHER));
        canvas.layer(layer => layer.stamp([" v v v ", "  vvvv ", "lllllll", "lllllll", "lllglll", "lllllll", " lllll "], lean + 4, 28 + bob, {l: LEATHER, g: GOLD, v: HERB}));
        drawTorso(canvas, pose, [[-5, 19], [6, 19], [6, 25], [3, 32], [1, 34], [-1, 31], [-4, 25]], SNOW_BEARD);
        drawArms(canvas, pose, ArmPlace.BeforeBody, ALDO_ARMS);
        drawFacing(canvas, pose, () => {
            canvas.layer(layer => layer.stamp([" hhh", "hhhh", "hhhh", "hhhh", " hhh", "hhh "], left - 2, top + 4, {h: SNOW_BEARD}));
            drawHead(canvas, left, top, pose.mood, {skin: FAIR, brow: SNOW_BEARD, cheek: ROSY});
            canvas.layer(layer => layer.stamp([
                "hh           ",
                "hh           ",
                "hhh          ",
                "hhhhhhhhhhhhh",
                "hhhhhh   hhhh",
                "hhhhhhhhhhhhh",
                " hhhhhhhhhhh ",
                "  hhhhhhhhh  ",
            ], left, top + 5, {h: SNOW_BEARD}));
            canvas.layer(layer => layer.stamp([
                "    bbbbb    ",
                "  bbbbbbbbb  ",
                " bbbbbbbbbbb ",
                "bbbbbbbbbbbbb",
                "ggggggggggggg",
            ], left, top - 3, {b: BLUE_ROBE, g: GOLD}));
        });
        drawArms(canvas, pose, ArmPlace.BeforeHead, ALDO_ARMS);
        drawGroundShadow(canvas, 10);
    },
};

const PLUM_DRESS = shaded("#b868c0", "#84408c", "#54265e");
const PLUM_PANEL = shaded("#f0c8e4", "#d49cc8", "#986898");
const POWDERED_HAIR = shaded("#fffaf4", "#e8dcdc", "#b4a0ac");
const FAN = shaded("#fff4d8", "#f8d890", "#d0a050");
const FAN_ROWS = [
    "    fpf    ",
    "  pffpffp  ",
    " fpffpffpf ",
    "ffpffpffpff",
    " ffpfpfpff ",
    "  ffpppff  ",
    "    fpf    ",
    "     p     ",
];
const FAN_REACH: Point = [-4, -7];
const ODILE_ARMS: ArmLook = {sleeve: PLUM_DRESS, hand: LINEN, shoulderY: 22};

const ODILE: PersonArt = {
    name: "regularOdile",
    draw(canvas, pose) {
        const [left, top] = headPlace(pose, 9), lean = CENTRE_X + pose.leanPx, bob = pose.bobPx, swish = Math.round(pose.sway * 1.5);
        drawLegs(canvas, pose, {trousers: LINEN, boots: DARK_LEATHER}, 34);
        drawTorso(canvas, pose, [[-4, 27], [4, 27], [11, 31], [14 + swish, 40], [-14 + swish, 40], [-11, 31]], PLUM_DRESS);
        drawTorso(canvas, pose, [[-1, 27], [3, 27], [8 + swish, 40], [-3 + swish, 40]], PLUM_PANEL);
        canvas.detail(layer => layer.limb([[lean - 13 + swish, 39.5 + bob], [lean + 13 + swish, 39.5 + bob]], 1, GOLD));
        drawArms(canvas, pose, ArmPlace.BehindBody, ODILE_ARMS);
        drawTorso(canvas, pose, [[-6, 20], [6, 20], [4, 28], [-4, 28]], PLUM_DRESS);
        drawTorso(canvas, pose, [[0, 20], [5, 20], [2, 26]], FAIR);
        drawArms(canvas, pose, ArmPlace.BeforeBody, ODILE_ARMS);
        drawFacing(canvas, pose, () => {
            canvas.layer(layer => layer.stamp(["   pp", "  ppp", " ppp ", "pppp ", "ppp  ", "pp   "], left - 3, top - 11, {p: PLUM_DRESS}));
            drawHead(canvas, left, top, pose.mood, {skin: FAIR, brow: flat("#8c7078"), cheek: flat("#ec7c84")});
            canvas.layer(layer => layer.stamp([
                "     hhhhh     ",
                "   hhhhhhhhh   ",
                "  hhhhhhhhhhh  ",
                "  hhhhhhhhhhh  ",
                " hhhhhhhhhhhhh ",
                " hhhhhhhhhhhhh ",
                " hhhhhhhhhhhhh ",
                " ggggggggggggg ",
                " hhhhhhhhhhhhhh",
                "hhhhhhhhhhhhhhh",
                "hhhhhhh   hhhhh",
                "hhhhh        hh",
                "hhhh           ",
                "hhhh           ",
                " hhhh          ",
                "hhhh           ",
                "hhhh           ",
                " hh            ",
            ], left - 2, top - 10, {h: POWDERED_HAIR, g: GOLD}));
            canvas.detail(layer => layer.put(left + 9, top + 8, flat("#5a2a34")));
        });
        drawArms(canvas, pose, ArmPlace.BeforeHead, ODILE_ARMS);
        if (pose.holding === Holding.Nothing && pose.farArm !== ArmPlace.BeforeBody) canvas.layer(layer => layer.stamp(FAN_ROWS, ...farHandSpot(pose, FAN_REACH), {f: FAN, p: PLUM_DRESS}));
        drawGroundShadow(canvas, 13);
    },
};

export const REGULARS: readonly PersonArt[] = [MARTA, TOBIAS, BRAM, PIP, SABLE, NETTIE, ALDO, ODILE];

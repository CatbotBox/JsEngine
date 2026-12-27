import type {Point} from "../canvas";
import {flat, shaded} from "../ink";
import {CLAY, COPPER, OAK} from "../materials";
import {CENTRE_X, drawArms, drawFacing, drawGroundShadow, drawLegs, drawTorso, farHandSpot, headPlace, shifted} from "./body";
import type {ArmLook} from "./body";
import type {PersonArt} from "./customers";
import {drawHead} from "./face";
import {ArmPlace, Holding, Luggage} from "./pose";
import type {Pose} from "./pose";
import {CRIMSON, DARK_LEATHER, FAIR, GOLD, GREY_HAIR, LEATHER, LENS, LINEN, PARCHMENT, ROSY, SNOW_BEARD, TANNED, WARM_CHEEK, WICKER} from "./wardrobe";

interface Carrying {
    readonly handAt: Point;
    readonly raisedOutPx: number;
}

function carrying(pose: Pose, {handAt, raisedOutPx}: Carrying): Pose {
    if (pose.luggage === Luggage.SetDown) return pose;
    const [handX, handY] = pose.farHand, raised = handY < 0;
    return {...pose, farHand: raised ? [handX + raisedOutPx, handY] : handAt};
}

function farHandFree(pose: Pose): boolean {
    return pose.holding === Holding.Nothing && pose.farArm === ArmPlace.BehindBody;
}

const CHARCOAL_COAT = shaded("#72707e", "#4a4856", "#2e2c3a");
const CHARCOAL_TROUSERS = shaded("#5c5a66", "#403e4a", "#2a2832");
const BOWLER = shaded("#64606e", "#3a3844", "#24222c");
const TICK = flat("#4e9a48");
const CROSS = flat("#c83c38");
const WRITING = flat("#8c8078");
const MONOCLE_RIM = flat("#b8803c");
const CLIPBOARD_ROWS = [
    "bbbggbbb",
    "bppppppb",
    "bpwwwtpb",
    "bppppppb",
    "bpwwpxpb",
    "bppppppb",
    "bpwwwxpb",
    "bppppppb",
    "bbbbbbbb",
];
const CLIPBOARD_INKS = {b: OAK, g: GOLD, p: PARCHMENT, w: WRITING, t: TICK, x: CROSS};
const CLIPBOARD_REACH: Point = [-1, -7];
const CLIPBOARD_CARRIED: Carrying = {handAt: [10, 5], raisedOutPx: 4};
const INSPECTOR_ARMS: ArmLook = {sleeve: CHARCOAL_COAT, hand: LINEN, shoulderY: 20};

const INSPECTOR: PersonArt = {
    name: "specialInspector",
    draw(canvas, stance) {
        const pose = carrying(stance, CLIPBOARD_CARRIED), [left, top] = headPlace(pose, 7), lean = CENTRE_X + pose.leanPx, bob = pose.bobPx, swish = Math.round(pose.sway), writing = farHandFree(pose);
        if (!writing) canvas.layer(layer => layer.stamp(CLIPBOARD_ROWS, lean - 12, 22 + bob, CLIPBOARD_INKS));
        drawArms(canvas, pose, ArmPlace.BehindBody, INSPECTOR_ARMS);
        drawLegs(canvas, pose, {trousers: CHARCOAL_TROUSERS, boots: DARK_LEATHER});
        drawTorso(canvas, pose, [[-6, 16], [6, 16], [5, 26], [7 + swish, 39], [-7 + swish, 39], [-6, 26]], CHARCOAL_COAT);
        drawTorso(canvas, pose, [[0, 16], [5, 16], [3, 23]], LINEN);
        canvas.detail(layer => layer.stamp(["rr", "rr", " r", " r"], lean + 2, 17 + bob, {r: CRIMSON}).stamp(["g", " ", " ", "g", " ", " ", "g"], lean + 3, 25 + bob, {g: GOLD}));
        drawArms(canvas, pose, ArmPlace.BeforeBody, INSPECTOR_ARMS);
        drawFacing(canvas, pose, () => {
            drawHead(canvas, left, top, pose.mood, {skin: FAIR, brow: flat("#4c4854"), cheek: FAIR});
            canvas.layer(layer => layer.stamp(["hhh", "hhh", "hh ", "hhh", " hh"], left, top + 3, {h: GREY_HAIR}));
            canvas.detail(layer => layer.stamp([" mmm ", "ml  m", "ml  m", "ml  m", " mmm ", "m    ", "m    "], left + 8, top + 3, {m: MONOCLE_RIM, l: LENS}).stamp([" hhhh", "h    h"], left + 5, top + 8, {h: GREY_HAIR}));
            canvas.layer(layer => layer.stamp(["ss", "sss"], left + 12, top + 7, {s: FAIR}));
            canvas.layer(layer => layer.stamp([
                "      kkkkk      ",
                "    kkkkkkkkk    ",
                "   kkkkkkkkkkk   ",
                "   kkkkkkkkkkk   ",
                "   kkkkkkkkkkk   ",
                "kk rrrrrrrrrrr kk",
                " kkkkkkkkkkkkkkk ",
                "  kkkkkkkkkkkkk  ",
            ], left - 2, top - 5, {k: BOWLER, r: CRIMSON}));
        });
        drawArms(canvas, pose, ArmPlace.BeforeHead, INSPECTOR_ARMS);
        if (writing) canvas.layer(layer => layer.stamp(CLIPBOARD_ROWS, ...farHandSpot(pose, CLIPBOARD_REACH), CLIPBOARD_INKS));
        drawGroundShadow(canvas, 9);
    },
};

const CANARY_WAISTCOAT = shaded("#ffe870", "#f0c030", "#b07c24");
const LILAC_SHIRT = shaded("#f0e6fa", "#ccbce4", "#8c7cac");
const RAVEN_HAIR = shaded("#7a6a94", "#3a2c48", "#221a2c");
const APRON_WHITE = shaded("#ffffff", "#f0ecec", "#b8b4c0");
const APRON_STRIPE = flat("#3c5cb0");
const RIVAL_TROUSERS = shaded("#7c5078", "#5a3858", "#3c243c");
const HOT_PINK = shaded("#f870a8", "#d84080", "#942858");
const SIGN_ROWS = [
    "wwwwwwwwww",
    "wwrrwwwrww",
    "wwrrwwrwww",
    "wwwwwrwwww",
    "wwwwrwrrww",
    "wwwrwwrrww",
    "wwwwwwwwww",
];
const SIGN_INKS = {w: PARCHMENT, r: CROSS};
const SIGN_ABOVE_GRIP: Point = [0, -17];
const SIGN_ON_FLOOR: Point = [1, 21];
const SIGN_POST_X = 4;
const SIGN_HEIGHT_PX = SIGN_ROWS.length;
const GRIPPED_POST_PX = 13;
const PLANTED_POST_PX = 13;
const SIGN_CARRIED: Carrying = {handAt: [10, 5], raisedOutPx: 0};
const RIVAL_ARMS: ArmLook = {sleeve: LILAC_SHIRT, hand: FAIR};

const RIVAL: PersonArt = {
    name: "specialRival",
    draw(canvas, stance) {
        const pose = carrying(stance, SIGN_CARRIED), [left, top] = headPlace(pose, 8), lean = CENTRE_X + pose.leanPx, bob = pose.bobPx, planted = pose.luggage === Luggage.SetDown;
        const [signX, signY] = planted ? SIGN_ON_FLOOR : farHandSpot(pose, SIGN_ABOVE_GRIP);
        canvas.layer(layer => layer.rect(signX + SIGN_POST_X, signY + SIGN_HEIGHT_PX, 2, planted ? PLANTED_POST_PX : GRIPPED_POST_PX, OAK));
        canvas.layer(layer => layer.stamp(SIGN_ROWS, signX, signY, SIGN_INKS));
        drawArms(canvas, pose, ArmPlace.BehindBody, RIVAL_ARMS);
        drawLegs(canvas, pose, {trousers: RIVAL_TROUSERS, boots: DARK_LEATHER});
        drawTorso(canvas, pose, [[-6, 18], [6, 18], [8, 23], [6, 30], [-5, 30], [-7, 24]], CANARY_WAISTCOAT);
        drawTorso(canvas, pose, [[-5, 27], [6, 27], [8, 37], [-7, 37]], APRON_WHITE);
        canvas.detail(layer => [[-3.5, -4.5], [-0.5, -1.5], [2.5, 2.5], [4.5, 5.5]].forEach(([waistX, hemX]) => layer.limb([[lean + waistX, 28.5 + bob], [lean + hemX, 36 + bob]], 1, APRON_STRIPE)));
        canvas.detail(layer => layer.rect(lean - 5, 27 + bob, 11, 1, APRON_STRIPE).stamp(["g", " ", "g"], lean + 3, 22 + bob, {g: RIVAL_TROUSERS}));
        drawArms(canvas, pose, ArmPlace.BeforeBody, RIVAL_ARMS);
        drawFacing(canvas, pose, () => {
            drawHead(canvas, left, top, pose.mood, {skin: FAIR, brow: RAVEN_HAIR, cheek: ROSY});
            canvas.layer(layer => layer.stamp([
                "         hhhhhh   ",
                "      hhhhhhhhhhh ",
                "    hhhhhhhhhhhhhh",
                "   hhhhhhhhhhhhhhh",
                "  hhhhhhhhhhhhhhhh",
                " hhhhhhhhhhhhhhhh ",
                " hhhhhhhhhhhhhh   ",
                " hhhhhhhh         ",
                " hhhhh            ",
                " hhhhh            ",
                " hhhh             ",
                "  hhh             ",
                "  hh              ",
            ], left - 2, top - 6, {h: RAVEN_HAIR}));
            canvas.detail(layer => layer.stamp([
                "h         h",
                "hhhhh hhhhh",
            ], left + 3, top + 7, {h: RAVEN_HAIR}));
            canvas.layer(layer => layer.stamp(["pp pp", "ppppp", "pp pp"], left + 5, top + 11, {p: HOT_PINK}));
        });
        drawArms(canvas, pose, ArmPlace.BeforeHead, RIVAL_ARMS);
        drawGroundShadow(canvas, 10);
    },
};

const PETROL_COAT = shaded("#4c88a0", "#2c5c78", "#1c3a52");
const MAYOR_HAT = shaded("#4c88a0", "#26506a", "#182f44");
const CLARET_WAISTCOAT = shaded("#d85858", "#ac343e", "#70202e");
const TANGERINE_PLUME = shaded("#ffd078", "#f49038", "#b45424");
const RED_NOSE = shaded("#f8a088", "#e07860", "#b05044");
const SCROLL_SHEET: readonly Point[] = [[-4, 4], [1, 6], [6, -7], [1, -9]];
const SCROLL_RIBBON: readonly Point[] = [[-2.5, -1], [3, 1.5], [3.5, 0], [-1.8, -2.8]];
const SCROLL_CARRIED: Carrying = {handAt: [14, 5], raisedOutPx: 5};
const SCROLL_REACH: Point = [0, 0];
const MAYOR_ARMS: ArmLook = {sleeve: PETROL_COAT, hand: LINEN, shoulderY: 23};

const MAYOR: PersonArt = {
    name: "specialMayor",
    draw(canvas, stance) {
        const pose = carrying(stance, SCROLL_CARRIED), [left, top] = headPlace(pose, 10), lean = CENTRE_X + pose.leanPx, bob = pose.bobPx, waving = farHandFree(pose);
        const [scrollX, scrollY] = waving ? farHandSpot(pose, SCROLL_REACH) : [lean - 13, 27 + bob];
        const drawScroll = (): void => {
            canvas.layer(layer => layer.polygon(shifted(SCROLL_SHEET, scrollX, scrollY), PARCHMENT));
            canvas.detail(layer => layer.polygon(shifted(SCROLL_RIBBON, scrollX, scrollY), CROSS).stamp(["ww ", " ww"], scrollX + 2, scrollY - 8, {w: WRITING}));
        };
        if (!waving) drawScroll();
        drawArms(canvas, pose, ArmPlace.BehindBody, MAYOR_ARMS);
        drawLegs(canvas, pose, {trousers: LINEN, boots: DARK_LEATHER}, 34);
        drawTorso(canvas, pose, [[-7, 20], [7, 20], [12, 25], [14, 31], [12, 38], [-12, 39], [-14, 31], [-11, 25]], PETROL_COAT);
        drawTorso(canvas, pose, [[-3, 20], [6, 20], [11, 26], [12, 31], [10, 37], [-3, 37], [-5, 30]], CLARET_WAISTCOAT);
        canvas.layer(layer => layer.limb([[lean - 5, 21 + bob], [lean - 3, 26 + bob], [lean + 3, 29 + bob], [lean + 8, 26 + bob], [lean + 8, 22 + bob]], 2, GOLD));
        canvas.layer(layer => layer.stamp([" ggg ", "ggrgg", "grrrg", "ggrgg", " ggg "], lean + 1, 28 + bob, {g: GOLD, r: flat("#3c80c0")}));
        drawArms(canvas, pose, ArmPlace.BeforeBody, MAYOR_ARMS);
        drawFacing(canvas, pose, () => {
            drawHead(canvas, left, top, pose.mood, {skin: FAIR, brow: SNOW_BEARD, cheek: flat("#e87c6c")});
            canvas.layer(layer => layer.stamp(["hhhh  ", "hhhh  ", "hhhh  ", "hhhh  ", "hhhhh ", " hhhhhh", " hhhhhhh", "  hhhhh"], left - 1, top + 3, {h: SNOW_BEARD}));
            canvas.layer(layer => layer.stamp(["  h", " hh", "hhh"], left + 11, top + 7, {h: SNOW_BEARD}));
            canvas.layer(layer => layer.stamp(["nn", "nn"], left + 8, top + 6, {n: RED_NOSE}));
            canvas.layer(layer => layer.stamp(["   fff ", " fffff ", "fffff  ", "ffff   ", "ffff   ", " fff   ", " ffff  ", "  fff  "], left - 5, top - 9, {f: TANGERINE_PLUME}));
            canvas.layer(layer => layer.stamp([
                "  tttttttttttt  ",
                "  tttttttttttt  ",
                "  tttttttttttt  ",
                "   tttttttttt   ",
                "   tttttttttt   ",
                "   tttttttttt   ",
                "   gggggggggg   ",
                "   gggggggggg   ",
                " tttttttttttttt ",
                "tttttttttttttttt",
            ], left - 1, top - 8, {t: MAYOR_HAT, g: GOLD}));
        });
        drawArms(canvas, pose, ArmPlace.BeforeHead, MAYOR_ARMS);
        if (waving) drawScroll();
        drawGroundShadow(canvas, 13);
    },
};

const DUSTY_CLOAK = shaded("#b0907c", "#8a6a5c", "#5c443e");
const SAND_MANTLE = shaded("#ecd09c", "#cca870", "#947448");
const TURQUOISE = shaded("#78dcd0", "#3cacac", "#246c78");
const TRAVEL_HAT = shaded("#a88c5c", "#7c623e", "#523e2a");
const INDIGO_PACK = shaded("#7c7cc0", "#545498", "#363666");
const PATCH = flat("#e0b048");
const CARPET = shaded("#e06850", "#b84038", "#7c2830");
const BLACK_BEARD = shaded("#5c4844", "#3a2c2c", "#241c1e");
const MERCHANT_ARMS: ArmLook = {sleeve: SAND_MANTLE, hand: TANNED};

const MERCHANT: PersonArt = {
    name: "specialMerchant",
    draw(canvas, pose) {
        const [left, top] = headPlace(pose, 9), lean = CENTRE_X + pose.leanPx, bob = pose.bobPx, swish = Math.round(pose.sway * 1.5);
        canvas.layer(layer => layer.stamp([
            "  kkkkkkkkkk ",
            " kkkkkkkkkkkk",
            "kkkkkkkkkkkkk",
            "kkkkkkkkkkkkk",
            "lllllllllllll",
            "kkkkkkkkkkkkk",
            "kkppppkkkkkkk",
            "kkppppkkkkkkk",
            "kkppppkkkkkkk",
            "kkppppkkkkkkk",
            "kkkkkkkkkkkkk",
            "lllllllllllll",
            "kkkkkkkkkkkkk",
            "kkkkkkkkkkkkk",
            "kkkkkkkkkkkkk",
            " kkkkkkkkkkkk",
            "  kkkkkkkkkk ",
        ], lean - 19, 10 + bob, {k: INDIGO_PACK, l: LEATHER, p: PATCH}));
        canvas.layer(layer => layer.stamp([
            " rrrrrrrrrrrrrr ",
            "rcrryrrryrrryrrr",
            "crcryrrryrrryrrr",
            "rcrryrrryrrryrrr",
            " rrrrrrrrrrrrrr ",
        ], lean - 20, 5 + bob, {r: CARPET, c: LINEN, y: GOLD}));
        canvas.layer(layer => layer.stamp(["   i   ", "   i   ", " ccccc ", "ccccccc", "ccccccc", " ccccc "], lean - 18 - swish, 26 + bob, {i: DARK_LEATHER, c: COPPER}));
        canvas.layer(layer => layer.stamp([" i ", " t ", "ttt", "ttt", "ttt"], lean - 11 - swish, 27 + bob, {i: DARK_LEATHER, t: TURQUOISE}));
        drawArms(canvas, pose, ArmPlace.BehindBody, MERCHANT_ARMS);
        drawLegs(canvas, pose, {trousers: DUSTY_CLOAK, boots: LEATHER}, 34);
        drawTorso(canvas, pose, [[-6, 20], [6, 20], [8, 30], [10 - swish, 39], [6 - swish, 37], [2 - swish, 39], [-3 - swish, 37], [-6 - swish, 40], [-10 - swish, 38], [-8, 30]], DUSTY_CLOAK);
        drawTorso(canvas, pose, [[-7, 18], [7, 18], [9, 26], [9, 31], [5, 29], [1, 32], [-3, 29], [-6, 32], [-10, 29], [-9, 25]], SAND_MANTLE);
        drawArms(canvas, pose, ArmPlace.BeforeBody, MERCHANT_ARMS);
        drawFacing(canvas, pose, () => {
            drawHead(canvas, left, top, pose.mood, {skin: TANNED, brow: BLACK_BEARD, cheek: WARM_CHEEK});
            canvas.layer(layer => layer.stamp(["tttttttttttt", "tttttttttttt", " tttttttttt "], left, top + 11, {t: TURQUOISE}));
            canvas.layer(layer => layer.stamp([
                "hhh          ",
                "hhh          ",
                "hh           ",
                "hhh  hhhhhh  ",
                "hhhhhh   hhhh",
                "hhhhhhhhhhhhh",
                " hhhhhhhhhhh ",
                "   hhhhhhh   ",
                "     ggg     ",
                "     hhh     ",
                "      h      ",
            ], left, top + 4, {h: BLACK_BEARD, g: GOLD}));
            canvas.layer(layer => layer.stamp([
                "          aaaaaa         ",
                "        aaaaaaaaaa       ",
                "        aaaaaaaaaa       ",
                "       aaaaaaaaaaaa      ",
                "       tttttttttttt      ",
                "    aaaaaaaaaaaaaaaaaa   ",
                " aaaaaaaaaaaaaaaaaaaaaaa ",
                "aaaaa               aaaaa",
            ], left - 6, top - 5, {a: TRAVEL_HAT, t: CLAY}));
        });
        drawArms(canvas, pose, ArmPlace.BeforeHead, MERCHANT_ARMS);
        drawGroundShadow(canvas, 13);
    },
};

const TEMPLE_ROBE = shaded("#fffaf0", "#f0e6d4", "#bcac9c");
const DOVE_VEIL = shaded("#c0d8f0", "#90b0d4", "#6080a8");
const WHITE_BAND = shaded("#ffffff", "#f6f4f4", "#c4c4d0");
const ROPE = flat("#b08850");
const WEAVE = flat("#7a5028");
const ALMS_ROWS = [
    "  wwwwww  ",
    " w      w ",
    "w        w",
    "w bb  gg w",
    "wbbbbggggw",
    "wwwwwwwwww",
    "wvwvwvwvww",
    " wvwvwvww ",
    " wwwwwwww ",
];
const ALMS_INKS = {w: WICKER, v: WEAVE, b: flat("#e0a058"), g: GOLD};
const ALMS_REACH: Point = [-4, 0];
const ALMS_ON_FLOOR: Point = [1, 34];
const ALMS_CARRIED: Carrying = {handAt: [11, 5], raisedOutPx: 5};
const SISTER_ARMS: ArmLook = {sleeve: TEMPLE_ROBE, hand: FAIR, shoulderY: 25};

const SISTER: PersonArt = {
    name: "specialSister",
    draw(canvas, stance) {
        const pose = carrying(stance, ALMS_CARRIED), [left, top] = headPlace(pose, 12), lean = CENTRE_X + pose.leanPx, bob = pose.bobPx, swish = Math.round(pose.sway);
        drawArms(canvas, pose, ArmPlace.BehindBody, SISTER_ARMS);
        drawLegs(canvas, pose, {trousers: TEMPLE_ROBE, boots: LEATHER}, 35);
        drawTorso(canvas, pose, [[-5, 22], [5, 22], [6, 30], [9 + swish, 40], [-9 + swish, 40], [-6, 30]], TEMPLE_ROBE);
        canvas.detail(layer => layer.rect(lean - 6, 31 + bob, 12, 1, ROPE).stamp(["o ", "o ", " o", "oo"], lean + 2, 32 + bob, {o: ROPE}));
        drawTorso(canvas, pose, [[-8, 17], [0, 18], [-3, 25], [-4, 33], [-11 - swish, 34], [-10, 25]], DOVE_VEIL);
        drawArms(canvas, pose, ArmPlace.BeforeBody, SISTER_ARMS);
        drawFacing(canvas, pose, () => {
            drawHead(canvas, left, top, pose.mood, {skin: FAIR, brow: GREY_HAIR, cheek: flat("#ec8c80")});
            canvas.layer(layer => layer.stamp([
                "wwwwwwwwwwww",
                "www       ww",
                "ww          ",
                "ww          ",
                "ww          ",
                "ww          ",
                "ww          ",
                "www         ",
                "wwwww    www",
                " wwwwwwwwwww",
                "  wwwwwwwww ",
            ], left + 1, top + 2, {w: WHITE_BAND}));
            canvas.layer(layer => layer.stamp([
                "      vvvvvv    ",
                "    vvvvvvvvvv  ",
                "  vvvvvvvvvvvvv ",
                " vvvvvvvvvvvvvvv",
                " vvvvvvvvvvvvvvv",
                "vvvv          vv",
                "vvv            v",
                "vvv             ",
                "vvv             ",
                "vvv             ",
                "vvv             ",
                "vvvv            ",
                "vvvvv           ",
                "vvvvvv          ",
                "vvvvvvv         ",
            ], left - 2, top - 3, {v: DOVE_VEIL}));
        });
        drawArms(canvas, pose, ArmPlace.BeforeHead, SISTER_ARMS);
        canvas.layer(layer => layer.stamp(ALMS_ROWS, ...(pose.luggage === Luggage.SetDown ? ALMS_ON_FLOOR : farHandSpot(pose, ALMS_REACH)), ALMS_INKS));
        drawGroundShadow(canvas, 10);
    },
};

export const SPECIALS: readonly PersonArt[] = [INSPECTOR, RIVAL, MAYOR, MERCHANT, SISTER];

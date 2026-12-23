import type {Canvas, Point} from "../canvas";
import {flat, shaded} from "../ink";
import {CENTRE_X, drawFarArm, drawGroundShadow, drawLegs, drawNearArm, headPlace, shifted} from "./body";
import {drawHead} from "./face";
import type {Pose} from "./pose";

export interface PersonArt {
    readonly name: string;
    draw(canvas: Canvas, pose: Pose): void;
}

const FAIR = shaded(0xfcdcb4, 0xf0bf94, 0xc88a66);
const TANNED = shaded(0xecb68c, 0xd69a70, 0xa86c4c);
const DEEP = shaded(0xc08660, 0xa06a48, 0x744630);
const ROSY = flat(0xe89a80);
const WARM_CHEEK = flat(0x9c5a40);
const LEATHER = shaded(0x9a6a42, 0x764c30, 0x4e3022);
const DARK_LEATHER = shaded(0x6a4a3a, 0x4c342c, 0x342220);
const GOLD = shaded(0xfff0a0, 0xf0c04a, 0xb07a2a);
const LINEN = shaded(0xfcf6e8, 0xe6dcc6, 0xb4a48e);
const STEEL = shaded(0xe4ecf2, 0xa8b4c0, 0x6c7888);

function torso(canvas: Canvas, pose: Pose, points: readonly Point[], ink: ReturnType<typeof shaded>): void {
    canvas.layer(layer => layer.polygon(shifted(points, CENTRE_X + pose.leanPx, pose.bobPx), ink));
}

const AMBER_COAT = shaded(0xf0b04c, 0xd08a30, 0x96581f);
const AMBER_PATCH = shaded(0xa8764a, 0x8a5a38, 0x643c28);
const AMBER_TROUSERS = shaded(0x6a6a8c, 0x4c4c6c, 0x34344e);
const AMBER_HAIR = shaded(0x8a5a36, 0x643e26, 0x44281a);
const AMBER_CAP = shaded(0x9a7a5a, 0x765a42, 0x523c2e);
const AMBER_SCARF = shaded(0xd8583c, 0xb03c2e, 0x7c2626);

const BARGAIN_HUNTER: PersonArt = {
    name: "customerAmber",
    draw(canvas, pose) {
        const [left, top] = headPlace(pose);
        drawFarArm(canvas, pose, {sleeve: AMBER_COAT, hand: FAIR});
        drawLegs(canvas, pose, {trousers: AMBER_TROUSERS, boots: LEATHER});
        torso(canvas, pose, [[-6, 18], [6, 18], [7, 27], [8, 35], [-8, 35], [-7, 27]], AMBER_COAT);
        canvas.detail(layer => layer.rect(CENTRE_X + 3 + pose.leanPx, 21 + pose.bobPx, 1, 14, flat(0x7c4a1e)).stamp(["pppp", "pppp", "pppp"], CENTRE_X - 5 + pose.leanPx, 30 + pose.bobPx, {p: AMBER_PATCH}));
        canvas.layer(layer => layer.stamp([" llll ", "llllll", "llgll ", "llllll", " llll "], CENTRE_X + 4 + pose.leanPx, 27 + pose.bobPx - Math.round(pose.sway), {l: LEATHER, g: GOLD}));
        canvas.layer(layer => layer.stamp([" rrrrrrrrr ", "rrrrrrrrrrr", " rrrrrrrrr "], left + 1, top + 11, {r: AMBER_SCARF}));
        canvas.layer(layer => layer.stamp(["rrr", "rrr", "rrr", "rr ", "r r"], left - 1 - Math.round(pose.sway), top + 13, {r: AMBER_SCARF}));
        drawNearArm(canvas, pose, {sleeve: AMBER_COAT, hand: FAIR});
        canvas.layer(layer => layer.stamp([" hhh", "hhhh", "hhhh", " hhh"], left - 1, top + 4, {h: AMBER_HAIR}));
        drawHead(canvas, left, top, pose.mood, {skin: FAIR, brow: flat(0x4a2c1c), cheek: ROSY});
        canvas.layer(layer => layer.stamp(["hhh", "hhh", "hhs", "hhs", " h "], left, top + 3, {h: AMBER_HAIR, s: FAIR}));
        canvas.layer(layer => layer.stamp([
            "    ccccccc    ",
            "  ccccccccccc  ",
            " ccccccccccccc ",
            "ccccccccccccccc",
            "ccccccccccccccccc",
            "        kkkkkkkkkk",
        ], left - 1, top - 3, {c: AMBER_CAP, k: shaded(0x5c4434, 0x4c382c, 0x362620)}));
        drawGroundShadow(canvas, 10);
    },
};

const TEAL_DRESS = shaded(0x5cc4b8, 0x3a9a9a, 0x24666e);
const TEAL_HAIR = shaded(0xfce48c, 0xe0b850, 0xa87c34);
const TEAL_KERCHIEF = shaded(0xf4f0e4, 0xd8ccbc, 0xa4948c);
const WICKER = shaded(0xd8a860, 0xb07e40, 0x7a5028);

const VILLAGER: PersonArt = {
    name: "customerTeal",
    draw(canvas, pose) {
        const [left, top] = headPlace(pose, 8), lean = CENTRE_X + pose.leanPx, bob = pose.bobPx, swish = Math.round(pose.sway * 1.5);
        canvas.layer(layer => layer.stamp([" hhh ", "hhhhh", "hhhhh", " hhhh", "  hh "], left - 4, top + 5, {h: TEAL_HAIR}));
        drawFarArm(canvas, pose, {sleeve: TEAL_DRESS, hand: TANNED}, 22);
        drawLegs(canvas, pose, {trousers: LINEN, boots: DARK_LEATHER}, 34);
        canvas.layer(layer => layer.polygon([[lean - 4, 27 + bob], [lean + 4, 27 + bob], [lean + 9 + swish, 39 + bob], [lean - 9 + swish, 39 + bob]], TEAL_DRESS));
        torso(canvas, pose, [[-5, 19], [5, 19], [5, 28], [-5, 28]], TEAL_DRESS);
        canvas.layer(layer => layer.polygon([[lean - 1, 22 + bob], [lean + 5, 22 + bob], [lean + 5, 28 + bob], [lean + 7 + swish, 37 + bob], [lean - 2 + swish, 37 + bob], [lean - 1, 28 + bob]], LINEN));
        canvas.detail(layer => layer.rect(lean - 5, 28 + bob, 11, 1, flat(0xa4948c)));
        drawNearArm(canvas, pose, {sleeve: TEAL_DRESS, hand: TANNED}, 22);
        const basketX = Math.round(lean + pose.nearHand[0]) - 4, basketY = Math.round(22 + bob + pose.nearHand[1]) + 2;
        canvas.layer(layer => layer.stamp(["  gg br  ", " gggbbrr ", "wwwwwwwww", "wvwvwvwvw", " wvwvwvw ", " wwwwwww "], basketX, basketY, {w: WICKER, v: flat(0x7a5028), g: flat(0x6ab04c), b: flat(0xe0b060), r: flat(0xd04a3a)}));
        drawHead(canvas, left, top, pose.mood, {skin: TANNED, brow: flat(0x96682c), cheek: ROSY});
        canvas.layer(layer => layer.stamp([
            "    kkkkkkk   ",
            "  kkkkkkkkkkk ",
            " kkkkkkkkkkkkk",
            "kkkkkkkhhhhhhk",
            "kkkkkhhhhhh hh",
            "kkkkhhhh     h",
            "kkkhhh        ",
            "kkkhh         ",
            "kkkh          ",
            " kkh          ",
            " kk           ",
        ], left - 1, top - 2, {k: TEAL_KERCHIEF, h: TEAL_HAIR}));
        drawGroundShadow(canvas, 10);
    },
};

const VIOLET_CLOAK = shaded(0xb488e8, 0x8a5ac0, 0x583488);
const VIOLET_LINING = shaded(0x4c3270, 0x3c265a, 0x2a1a42);
const VIOLET_TUNIC = shaded(0x8a8a92, 0x66666e, 0x46464e);
const VIOLET_HAIR = shaded(0x4a3a44, 0x32262e, 0x221820);

const ADVENTURER: PersonArt = {
    name: "customerViolet",
    draw(canvas, pose) {
        const [left, top] = headPlace(pose), lean = CENTRE_X + pose.leanPx, bob = pose.bobPx, swish = Math.round(pose.sway * 2);
        canvas.layer(layer => layer.limb([[lean - 12, 33 + bob], [lean - 7, 18 + bob]], 2.6, DARK_LEATHER).limb([[lean - 7, 17 + bob], [lean - 5.5, 12 + bob]], 1.8, LEATHER));
        canvas.layer(layer => layer.stamp([" g", "gg", "g "], lean - 9, 15 + bob, {g: GOLD}));
        canvas.layer(layer => layer.polygon([[lean - 6, 18 + bob], [lean + 5, 18 + bob], [lean + 6, 37 + bob], [lean - 11 - swish, 38 + bob]], VIOLET_LINING));
        drawFarArm(canvas, pose, {sleeve: VIOLET_TUNIC, hand: DEEP});
        drawLegs(canvas, pose, {trousers: VIOLET_TUNIC, boots: DARK_LEATHER});
        torso(canvas, pose, [[-5, 18], [6, 18], [6, 33], [-5, 33]], LINEN);
        canvas.detail(layer => layer.rect(lean - 5, 28 + bob, 11, 2, LEATHER).rect(lean + 1, 28 + bob, 3, 2, GOLD).limb([[lean - 4, 28 + bob], [lean + 5, 20 + bob]], 1.6, flat(0x4e3022)));
        canvas.layer(layer => layer.polygon([[lean - 7, 18 + bob], [lean + 1, 18 + bob], [lean - 2, 26 + bob], [lean - 4 - swish, 38 + bob], [lean - 12 - swish, 38 + bob], [lean - 9, 27 + bob]], VIOLET_CLOAK));
        drawNearArm(canvas, pose, {sleeve: VIOLET_CLOAK, hand: DEEP});
        drawHead(canvas, left, top, pose.mood, {skin: DEEP, brow: flat(0x241820), cheek: WARM_CHEEK});
        canvas.layer(layer => layer.stamp(["hhhhhhhhh", "hhh hh hh", "hh   h   "], left + 4, top - 1, {h: VIOLET_HAIR}));
        canvas.layer(layer => layer.stamp([
            "     vvvv     ",
            "   vvvvvvvvv  ",
            "  vvvvvvvvvvv ",
            " vvvvvvvvvvvvv",
            "vvvvvv      vv",
            "vvvvv         ",
            "vvvv          ",
            "vvvv          ",
            "vvvv          ",
            "vvvv          ",
            "vvvvv         ",
            " vvvvv       v",
            "  vvvvv     vv",
            "   vvvvvvvvvv ",
            "    vvvvgvvv  ",
        ], left - 2, top - 3, {v: VIOLET_CLOAK, g: GOLD}));
        canvas.layer(layer => layer.stamp(["vv ", " vv", "  v"], left - 4, top - 1, {v: VIOLET_CLOAK}));
        drawGroundShadow(canvas, 10);
    },
};

const NOBLE_COAT = shaded(0xd05070, 0x9a2a4a, 0x621a34);
const NOBLE_BREECHES = shaded(0x5a5a84, 0x3c3c5c, 0x28283e);
const NOBLE_HAIR = shaded(0xb8845a, 0x8a5c3a, 0x5e3c28);
const NOBLE_HAT = shaded(0x6c2a50, 0x4a1c3a, 0x321228);
const PLUME = shaded(0xfffaf0, 0xf0e4d0, 0xc0a898);

const NOBLE: PersonArt = {
    name: "customerNoble",
    draw(canvas, pose) {
        const [left, top] = headPlace(pose), lean = CENTRE_X + pose.leanPx, bob = pose.bobPx;
        drawFarArm(canvas, pose, {sleeve: NOBLE_COAT, hand: LINEN});
        const caneX = Math.round(CENTRE_X + pose.farHand[0]) + 1, caneTop = Math.round(21 + bob + pose.farHand[1]);
        canvas.layer(layer => layer.rect(caneX, caneTop, 1, Math.max(4, 40 - caneTop), flat(0x6e4a30)).rect(caneX - 1, caneTop - 2, 3, 2, GOLD));
        drawLegs(canvas, pose, {trousers: NOBLE_BREECHES, boots: DARK_LEATHER});
        torso(canvas, pose, [[-6, 18], [6, 18], [7, 26], [6, 28], [9, 36], [2, 36], [0, 29], [-3, 37], [-10, 37], [-7, 27]], NOBLE_COAT);
        torso(canvas, pose, [[0, 18], [5, 18], [4, 29], [1, 29]], GOLD);
        canvas.detail(layer => [21, 24, 27].forEach(y => layer.put(lean + 2, y + bob, flat(0x7c4a1e))));
        canvas.detail(layer => layer.limb([[lean - 9.5, 36.5 + bob], [lean - 3, 36.5 + bob]], 1, GOLD).limb([[lean + 3, 35.5 + bob], [lean + 8, 35.5 + bob]], 1, GOLD));
        drawNearArm(canvas, pose, {sleeve: NOBLE_COAT, hand: LINEN});
        canvas.layer(layer => layer.stamp([" hhh ", "hhhhh", "hhhhh", "hhhh ", "hhhhh", "hhhhh", " hhh "], left - 3, top + 4, {h: NOBLE_HAIR}));
        drawHead(canvas, left, top, pose.mood, {skin: FAIR, brow: flat(0x5e3c28), cheek: ROSY});
        canvas.detail(layer => layer.stamp(["hh h", "h   "], left + 8, top + 8, {h: flat(0x6a442c)}));
        canvas.layer(layer => layer.stamp(["hhh", "hhh", "hhh", " hh"], left, top + 3, {h: NOBLE_HAIR}));
        canvas.layer(layer => layer.stamp([" wwwwwwwww ", "wwwwwwwwwww", "w ww ww ww "], left + 1, top + 11, {w: LINEN}));
        canvas.layer(layer => layer.stamp([
            "      tttttt      ",
            "    tttttttttt    ",
            "    tttttttttt    ",
            "    gggggggggg    ",
            " tttttttttttttttt ",
            "tttttttttttttttttt",
        ], left - 2, top - 4, {t: NOBLE_HAT, g: GOLD}));
        canvas.layer(layer => layer.stamp(["  ppp  ", " ppppp ", "pppppp ", "ppp ppp", " ppp   ", "  pppp "], left - 3, top - 7, {p: PLUME}));
        drawGroundShadow(canvas, 10);
    },
};

const CHILD_HAIR = shaded(0xffa850, 0xe07a30, 0xa44c22);
const CHILD_SHIRT = shaded(0x7cb8f0, 0x4a8ad0, 0x2e5a98);
const CHILD_SHORTS = shaded(0xe0c8a4, 0xc0a480, 0x8c7058);
const CHILD_STRAPS = flat(0x8c5a34);
const CHILD_HEAD_TOP = 16;
const CHILD_DROP_PX = 8;

const CHILD: PersonArt = {
    name: "customerChild",
    draw(canvas, pose) {
        const [left, top] = headPlace({...pose, headDropPx: pose.headDropPx * 0.5}, CHILD_HEAD_TOP), lean = CENTRE_X + pose.leanPx, bob = pose.bobPx;
        const small: Pose = {...pose, nearHand: [pose.nearHand[0] * 0.8, pose.nearHand[1] * 0.6], farHand: [pose.farHand[0] * 0.8, pose.farHand[1] * 0.6], nearFoot: [pose.nearFoot[0] * 0.75, pose.nearFoot[1]], farFoot: [pose.farFoot[0] * 0.75, pose.farFoot[1]]};
        drawFarArm(canvas, small, {sleeve: CHILD_SHIRT, hand: FAIR}, 29);
        drawLegs(canvas, small, {trousers: CHILD_SHORTS, boots: DARK_LEATHER}, 35);
        canvas.layer(layer => layer.polygon([[lean - 5, 26 + bob], [lean + 5, 26 + bob], [lean + 5, 37 + bob], [lean - 5, 37 + bob]], CHILD_SHIRT));
        canvas.layer(layer => layer.rect(lean - 5, 26 + CHILD_DROP_PX + bob, 10, 4, CHILD_SHORTS));
        canvas.detail(layer => layer.rect(lean - 3, 28 + bob, 1, 6, CHILD_STRAPS).rect(lean + 2, 28 + bob, 1, 6, CHILD_STRAPS));
        drawNearArm(canvas, small, {sleeve: CHILD_SHIRT, hand: FAIR}, 29);
        drawHead(canvas, left, top, pose.mood, {skin: FAIR, brow: flat(0xa44c22), cheek: ROSY});
        canvas.detail(layer => layer.put(left + 6, top + 8, flat(0xd08a62)).put(left + 10, top + 8, flat(0xd08a62)));
        canvas.layer(layer => layer.stamp([
            "       h  hh    ",
            "   hh hhhhh hh  ",
            "    hhhhhhhhhh  ",
            "  hhhhhhhhhhhhh ",
            " hhhhhhhhhhhhhh ",
            "hhhhhhhhh hhh hh",
            "  hhhhhh   h   h",
            " hhhhh          ",
            "hhhhh           ",
            "  hhh           ",
            " hhh            ",
        ], left - 2, top - 5, {h: CHILD_HAIR}));
        drawGroundShadow(canvas, 8);
    },
};

const GUARD_TABARD = shaded(0xd85048, 0xb03030, 0x741e26);
const GUARD_MAIL = shaded(0x98a4b4, 0x707c8c, 0x4a5464);
const GUARD_TROUSERS = shaded(0x5c667c, 0x424a5c, 0x2c3242);
const SPEAR_WOOD = shaded(0xa87848, 0x805634, 0x583824);

const GUARD: PersonArt = {
    name: "customerGuard",
    draw(canvas, pose) {
        const [left, top] = headPlace(pose, 8), lean = CENTRE_X + pose.leanPx, bob = pose.bobPx;
        const spearX = Math.round(CENTRE_X + pose.farHand[0]) + 2, spearFoot = Math.min(41, 41 + bob);
        canvas.layer(layer => layer.rect(spearX, 6 + bob, 2, spearFoot - 6 - bob, SPEAR_WOOD));
        canvas.layer(layer => layer.stamp(["  s ", " ss ", " sss", "ssss", "ssss", " ss "], spearX - 1, bob, {s: STEEL}));
        drawFarArm(canvas, pose, {sleeve: GUARD_MAIL, hand: DARK_LEATHER});
        drawLegs(canvas, pose, {trousers: GUARD_TROUSERS, boots: STEEL});
        torso(canvas, pose, [[-7, 18], [7, 18], [7, 34], [-7, 34]], GUARD_MAIL);
        torso(canvas, pose, [[-3, 19], [6, 19], [6, 30], [7, 37], [-4, 37], [-3, 30]], GUARD_TABARD);
        canvas.detail(layer => layer.stamp(["  g  ", " ggg ", "ggggg", " ggg ", "  g  "], lean - 1, 21 + bob, {g: GOLD}).rect(lean - 7, 29 + bob, 14, 2, flat(0x4e3022)));
        drawNearArm(canvas, pose, {sleeve: GUARD_MAIL, hand: DARK_LEATHER});
        canvas.layer(layer => layer.ellipse(lean - 6, 21 + bob, 4, 3.4, STEEL));
        drawHead(canvas, left, top, pose.mood, {skin: TANNED, brow: flat(0x4a3020), cheek: WARM_CHEEK});
        canvas.detail(layer => layer.stamp([" hhhhhh ", "hhh  hhh"], left + 4, top + 8, {h: flat(0x5a3a28)}));
        canvas.layer(layer => layer.stamp([
            "     aaaaaa    ",
            "   aaaaaaaaaa  ",
            "  aaaaaaaaaaaa ",
            " aaaaaaaaaaaaa ",
            "aaaaaaaaaaaaaaaa",
            "kkkkkkkkkkkkkkkk",
            "aaaa            ",
            "aaaa            ",
            "aaaa            ",
            "aaaa            ",
            " aaaa           ",
            "  aaa           ",
        ], left - 1, top - 3, {a: STEEL, k: flat(0x4a5464)}));
        canvas.layer(layer => layer.stamp(["  rrrr  ", " rrrrrrr", "rrrrrrr ", "rrrr rr ", "rrr     ", "rr      "], left - 2, top - 7, {r: GUARD_TABARD}));
        drawGroundShadow(canvas, 11);
    },
};

export const CUSTOMERS: readonly PersonArt[] = [BARGAIN_HUNTER, VILLAGER, ADVENTURER, NOBLE, CHILD, GUARD];

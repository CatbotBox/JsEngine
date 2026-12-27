import {Canvas} from "./canvas";
import type {Layer} from "./canvas";
import type {EffectArt, EffectClip} from "./effects";
import {flat, shaded} from "./ink";
import type {Ink} from "./ink";
import {BRASS, CLAY, COPPER, DARK_OAK, DEEP_OAK, IRON, LEAF, NIGHT, OAK, PALE_OAK, SHINE, SOFT_SHADOW, TWINE} from "./materials";
import type {StillArt} from "./still";

const SHELF_WIDTH_PX = 52;
const TIER_PX = 12;
const BOARD_ROWS_PX = 6;
const POST_PX = 3;
const GRAIN = flat("#7c5030");
const BACK_BOARD = flat("#2a1b17");
const BACK_BOARD_SEAM = flat("#231613");

function shelf(name: string, tiers: number, firstBoardPx: number): StillArt {
    const heightPx = firstBoardPx + (tiers - 1) * TIER_PX + BOARD_ROWS_PX;
    return {name, picture: () => {
        const canvas = new Canvas(SHELF_WIDTH_PX, heightPx), inside = SHELF_WIDTH_PX - 2 * POST_PX;
        canvas.detail(layer => layer.rect(POST_PX, 0, inside, heightPx - 1, BACK_BOARD));
        canvas.detail(layer => [14, 26, 38].forEach(x => layer.rect(x, 0, 1, heightPx - 1, BACK_BOARD_SEAM)));
        for (let tier = 0; tier < tiers; tier++) {
            const top = firstBoardPx + tier * TIER_PX;
            canvas.detail(layer => layer.rect(POST_PX, top - 1, inside, 1, flat("#1c1112")).rect(POST_PX, top, inside, 3, flat("#7a4f30")).rect(POST_PX, top + 2, inside, 1, flat("#8e5e38")));
        }
        canvas.detail(layer => layer.rect(0, 0, 1, heightPx, NIGHT).rect(SHELF_WIDTH_PX - 1, 0, 1, heightPx, NIGHT).rect(1, 0, POST_PX - 1, heightPx, DARK_OAK).rect(SHELF_WIDTH_PX - POST_PX, 0, POST_PX - 1, heightPx, DARK_OAK));
        for (let tier = 0; tier < tiers; tier++) {
            const front = firstBoardPx + tier * TIER_PX + 3;
            canvas.detail(layer => layer.rect(0, front, SHELF_WIDTH_PX, 1, flat("#c48a50")).rect(0, front + 1, SHELF_WIDTH_PX, 1, flat("#9a663a")).rect(0, front + 2, SHELF_WIDTH_PX, 1, NIGHT));
        }
        return canvas;
    }};
}

const DOOR_WIDTH_PX = 30;
const DOOR_HEIGHT_PX = 48;
const DOORWAY = {left: 3, top: 4, width: 24, height: 44};
const PANE = {left: 7, top: 5, width: 10, height: 13};

function doorFrame(canvas: Canvas): void {
    canvas.detail(layer => layer.rect(0, 0, DOOR_WIDTH_PX, DOOR_HEIGHT_PX, DARK_OAK).rect(DOORWAY.left, DOORWAY.top, DOORWAY.width, DOORWAY.height, NIGHT));
    canvas.detail(layer => layer.rect(0, 0, DOOR_WIDTH_PX, 1, NIGHT).rect(0, 0, 1, DOOR_HEIGHT_PX, NIGHT).rect(DOOR_WIDTH_PX - 1, 0, 1, DOOR_HEIGHT_PX, NIGHT).rect(1, 1, DOOR_WIDTH_PX - 2, 1, flat("#9a6840")).rect(1, 1, 1, DOOR_HEIGHT_PX - 1, flat("#9a6840")));
}

function doorLeaf(canvas: Canvas, widthPx: number): void {
    const {left, top, height} = DOORWAY, narrow = widthPx / DOORWAY.width, x = (share: number): number => left + Math.round(share * narrow);
    canvas.layer(layer => layer.rect(left, top, widthPx, height, OAK));
    canvas.detail(layer => [6, 12, 18].forEach(seam => layer.rect(x(seam), top, 1, height, flat("#7c5030"))));
    canvas.detail(layer => [23, 40].forEach(row => layer.rect(left, top + row - 4, widthPx, 3, DARK_OAK).rect(left, top + row - 4, Math.max(2, Math.round(9 * narrow)), 1, flat("#4a4a54"))));
    canvas.detail(layer => layer.rect(x(PANE.left) - 1, top + PANE.top - 1, Math.round(PANE.width * narrow) + 2, PANE.height + 2, NIGHT));
}

function doorPicture(openShare: number): Canvas {
    const canvas = new Canvas(DOOR_WIDTH_PX, DOOR_HEIGHT_PX), leafWidth = Math.round(DOORWAY.width * (1 - openShare)), narrow = leafWidth / DOORWAY.width;
    doorFrame(canvas);
    canvas.cut(layer => layer.rect(DOORWAY.left + leafWidth, DOORWAY.top, DOORWAY.width - leafWidth, DOORWAY.height, NIGHT));
    doorLeaf(canvas, leafWidth);
    const paneLeft = DOORWAY.left + Math.round(PANE.left * narrow), paneWidth = Math.max(1, Math.round(PANE.width * narrow));
    canvas.cut(layer => layer.rect(paneLeft, DOORWAY.top + PANE.top, paneWidth, PANE.height, NIGHT));
    if (openShare === 0) {
        canvas.detail(layer => layer.rect(paneLeft + 5, DOORWAY.top + PANE.top, 1, PANE.height, DARK_OAK).rect(paneLeft, DOORWAY.top + PANE.top + 6, PANE.width, 1, DARK_OAK));
        canvas.layer(layer => layer.stamp([" gg ", "gggg", "gggg", " gg "], DOORWAY.left + 18, DOORWAY.top + 23, {g: BRASS}));
    } else canvas.detail(layer => layer.rect(DOORWAY.left + leafWidth, DOORWAY.top, 1, DOORWAY.height, NIGHT));
    return canvas;
}

const DOOR_FRAME_MS = 70;
const SHUT = 0;
const AJAR = 0.35;
const OPEN = 0.8;

function doorClip(name: string, ...openShares: readonly number[]): EffectClip {
    return {name, frameMs: DOOR_FRAME_MS, loop: "Once", pictures: openShares.map(share => () => doorPicture(share))};
}

export const DOOR_CLIPS: EffectArt = {name: "door", clips: [doorClip("shut", AJAR, SHUT), doorClip("open", AJAR, OPEN)]};

const COUNTER_WIDTH_PX = 44;
const COUNTER_HEIGHT_PX = 26;

const COUNTER: StillArt = {
    name: "counter",
    picture: () => {
        const canvas = new Canvas(COUNTER_WIDTH_PX, COUNTER_HEIGHT_PX);
        canvas.layer(layer => layer.rect(2, 5, 40, 19, OAK));
        canvas.detail(layer => [3, 16, 29].forEach(x => layer.rect(x, 8, 12, 13, flat("#7c5030")).rect(x + 1, 9, 11, 12, flat("#a8713f")).rect(x + 1, 9, 10, 11, flat("#8a5a34"))));
        canvas.detail(layer => layer.rect(2, 22, 40, 2, DARK_OAK).rect(2, 5, 40, 2, flat("#5c3a26")));
        canvas.layer(layer => layer.rect(1, 1, 42, 4, PALE_OAK));
        canvas.detail(layer => layer.rect(1, 1, 42, 2, flat("#e4b272")).rect(1, 4, 42, 1, flat("#966438")).rect(9, 2, 7, 1, flat("#d09c60")).rect(25, 2, 10, 1, flat("#d09c60")));
        return canvas.outline().beneath(layer => layer.rect(0, 24, COUNTER_WIDTH_PX, 2, SOFT_SHADOW));
    },
};

const RUG_RED = flat("#a03434");
const RUG_DEEP = flat("#7c2630");
const RUG_GOLD = flat("#e0b04a");

const RUG: StillArt = {
    name: "rug",
    picture: () => {
        const canvas = new Canvas(47, 11);
        canvas.detail(layer => layer.rect(2, 0, 43, 11, RUG_DEEP).rect(3, 1, 41, 9, RUG_GOLD).rect(4, 2, 39, 7, RUG_RED));
        canvas.detail(layer => [8, 15, 22, 29, 36].forEach(x => layer.stamp(["  g  ", " gdg ", "gdgdg", " gdg ", "  g  "], x - 1, 3, {g: RUG_GOLD, d: RUG_DEEP})));
        canvas.detail(layer => [1, 3, 5, 7, 9].forEach(y => layer.rect(0, y, 2, 1, RUG_GOLD).rect(45, y, 2, 1, RUG_GOLD)));
        return canvas;
    },
};

const BARREL: StillArt = {
    name: "swordBarrel",
    picture: () => {
        const canvas = new Canvas(35, 20);
        canvas.layer(layer => layer.stamp([
            "  bbbbbbbbbbbbbbbbbbbbbbbbbbb  ",
            " bbbbbbbbbbbbbbbbbbbbbbbbbbbbb ",
        ], 2, 1, {b: DEEP_OAK}));
        canvas.layer(layer => layer.polygon([[3, 3], [32, 3], [34, 10], [31, 18], [4, 18], [1, 10]], OAK));
        canvas.detail(layer => [8, 14, 20, 26].forEach(x => layer.rect(x, 3, 1, 15, GRAIN)));
        canvas.detail(layer => [[5, 2, 31], [14, 2, 31]].forEach(([y, left, width]) => layer.rect(left, y, width, 2, IRON)));
        return canvas.outline().beneath(layer => layer.rect(2, 18, 32, 2, SOFT_SHADOW));
    },
};

const SIGN_SHAPE = [[2, 3], [32, 3], [34, 5], [34, 12], [32, 14], [2, 14], [0, 12], [0, 5]] as const;

function sign(name: string, board: Ink, border: Ink, emblem: (layer: Layer) => void): StillArt {
    return {name, picture: () => new Canvas(36, 16)
        .detail(layer => layer.rect(7, 0, 1, 4, IRON).rect(28, 0, 1, 4, IRON))
        .layer(layer => layer.polygon(SIGN_SHAPE.map(([x, y]) => [x + 1, y]), border))
        .detail(layer => layer.rect(4, 5, 28, 7, board))
        .detail(emblem)
        .outline(),
    };
}

const PLAIN_SIGN = sign("shopSign", OAK, DARK_OAK, layer => {
    layer.stamp(["yyy  y  y  yy  yyy", "y    yyyy y  y y y", " yy  y  y y  y yyy", "yyy  y  y  yy  y  "], 9, 6, {y: flat("#f0d060")});
});

const PAINTED_SIGN = sign("paintedSign", shaded("#d05058", "#b03040", "#7c2030"), BRASS, layer => {
    layer.stamp(["yyy  y  y  yy  yyy", "y    yyyy y  y y y", " yy  y  y y  y yyy", "yyy  y  y  yy  y  "], 9, 6, {y: flat("#fff0a0")}).stamp(["y", "y"], 5, 7, {y: flat("#f0d060")}).stamp(["y", "y"], 30, 7, {y: flat("#f0d060")});
});

const KETTLE: StillArt = {
    name: "teaKettle",
    picture: () => new Canvas(19, 16)
        .detail(layer => layer.stamp(["   kkkkk   ", "  k     k  ", " k       k "], 3, 1, {k: IRON}))
        .layer(layer => layer.stamp(["cc ", " cc", " cc", "  c"], 13, 6, {c: COPPER}))
        .layer(layer => layer.stamp(["   ccccc   ", " ccccccccc ", "ccccccccccc", "ccccccccccc", "ccccccccccc", " ccccccccc ", "  ccccccc  "], 3, 7, {c: COPPER}))
        .layer(layer => layer.rect(6, 5, 5, 2, COPPER).rect(8, 4, 1, 1, BRASS))
        .detail(layer => layer.rect(5, 9, 1, 2, SHINE))
        .outline(),
};

const HERB_BUNDLE: StillArt = {
    name: "herbBundle",
    picture: () => new Canvas(9, 18)
        .detail(layer => layer.rect(4, 0, 1, 4, TWINE))
        .layer(layer => layer.stamp(["  tt ", " lll ", " ttt ", " llll", "lllll", "llllll", "llllll", "lllllll", " lllll ", "llllll ", " llll ", " l ll ", "   l "], 1, 3, {l: LEAF, t: TWINE}))
        .detail(layer => layer.put(3, 9, flat("#f0a8d0")).put(5, 11, flat("#f0a8d0")).put(4, 7, flat("#c8f090")))
        .outline(),
};

const CRYSTAL = shaded("#d0a8ff", "#9464d8", "#5a3a98");

const CRYSTAL_BALL: StillArt = {
    name: "crystalBall",
    picture: () => new Canvas(14, 14)
        .layer(layer => layer.stamp([" bbbbbb ", "bbbbbbbb"], 3, 10, {b: BRASS}))
        .layer(layer => layer.ellipse(7, 6, 5, 5, CRYSTAL))
        .detail(layer => layer.rect(4, 3, 2, 2, SHINE).put(4, 5, SHINE).put(9, 8, flat("#ffc8f0")).put(8, 4, flat("#b890f4")))
        .outline(),
};

const TRIM: StillArt = {
    name: "shelfTrim",
    picture: () => {
        const canvas = new Canvas(SHELF_WIDTH_PX, 4);
        canvas.detail(layer => layer.rect(0, 1, SHELF_WIDTH_PX, 1, flat("#ffe48c")).rect(0, 2, SHELF_WIDTH_PX, 1, flat("#e0a840")).rect(0, 3, SHELF_WIDTH_PX, 1, flat("#8a5a24")));
        canvas.detail(layer => [0, 24, 48].forEach(x => layer.rect(x, 1, 4, 3, flat("#f0c860")).rect(x + 1, 2, 2, 1, flat("#fff8d0"))));
        return canvas;
    },
};

const PLANT_ROWS = [
    "      l   l  l      ",
    "   ll  l l  ll  l   ",
    " l  ll llll ll ll   ",
    "  ll lllllllll  ll  ",
    "l  lllll llllllll  l",
    " llllll lllll lllll ",
    "   ll llllllll ll   ",
    " lllll llllll lllll ",
    "l   llll llllll   l ",
    "      llllll        ",
];

function plant(name: string, bloom: Ink): StillArt {
    return {name, picture: () => new Canvas(23, 26)
        .layer(layer => layer.polygon([[6, 15], [17, 15], [15.5, 24], [7.5, 24]], CLAY))
        .layer(layer => layer.rect(5, 13, 13, 3, CLAY))
        .layer(layer => layer.stamp(PLANT_ROWS, 1, 3, {l: LEAF}))
        .detail(layer => ([[4, 5], [9, 3], [15, 5], [18, 8], [6, 9], [12, 7]] as const).forEach(([x, y]) => layer.stamp([" b ", "bbb", " b "], x - 1, y - 1, {b: bloom})))
        .outline()
        .beneath(layer => layer.rect(4, 24, 15, 2, SOFT_SHADOW)),
    };
}

const CAT_ROWS = [
    "  c   c              ",
    "  cc cc           cc ",
    "  ccccc            cc",
    " ccccccc    ccccc  cc",
    " cecccec ccccccccc cc",
    " cccnccccccccccccccc ",
    "  wwwwccccccccccccc  ",
    "   wwwccccccccccccc  ",
    "   wwwwcccccccccccc  ",
    "   www cc    ccc ccc ",
    "   ww  ww    ww   ww ",
];

function cat(name: string, coat: Ink, stripe: Ink, bib: Ink, eye: Ink): StillArt {
    return {name, picture: () => new Canvas(24, 16)
        .layer(layer => layer.stamp(CAT_ROWS, 1, 2, {c: coat, w: bib, e: eye, n: flat("#d87888")}))
        .detail(layer => [12, 15, 18].forEach(x => layer.rect(x, 6, 1, 3, stripe)))
        .outline()
        .beneath(layer => layer.rect(3, 13, 19, 2, SOFT_SHADOW)),
    };
}

export const FITTINGS: readonly StillArt[] = [
    shelf("shelf", 3, 10), shelf("titleShelf", 2, 10), COUNTER, RUG, BARREL, PLAIN_SIGN, PAINTED_SIGN, KETTLE, HERB_BUNDLE, CRYSTAL_BALL, TRIM,
    plant("fern", flat("#9cd868")), plant("flowers", flat("#f08ab0")),
    cat("gingerCat", shaded("#f0b060", "#d08a40", "#96582a"), flat("#a0622a"), shaded("#fff4e0", "#f0e0c8", "#c0a890"), flat("#2c4a24")),
    cat("blackCat", shaded("#54525e", "#38363f", "#24222a"), flat("#2a2830"), shaded("#fcf6ec", "#e8e0d0", "#b0a8a0"), flat("#e8d040")),
];

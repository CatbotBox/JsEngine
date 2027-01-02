import {Random} from "../../../src/engine/math";
import type {HexColorText} from "../../../src/engine/rendering";
import {Canvas} from "../../shopkeeper/art/canvas";
import type {Picture} from "../../shopkeeper/art/canvas";
import {shaded} from "../../shopkeeper/art/ink";
import {hashed} from "../../swarm/art/noise";
import {AMBER_LEAVES, crownBalls, DEEP_LEAVES, LIME_LEAVES, OAK_LEAVES, paintLeaves, PINE_LEAVES, ROSE_LEAVES} from "./foliage";
import type {FoliageColors, LeafBall} from "./foliage";
import {BRASS, DARK_STEEL, LAMP_GLASS, RED_PAINT, STEEL} from "./palette";
import {Paper, rgbOf} from "./paper";

const StoneTop = {Mossy: "Mossy", Bare: "Bare"} as const;

type StoneTop = typeof StoneTop[keyof typeof StoneTop];

const Vein = {Spots: "Spots", Crystals: "Crystals"} as const;

type Vein = typeof Vein[keyof typeof Vein];

const SHADE_RGB = rgbOf("#1c2a2e");
const SHADE_ALPHA = 70;
const LEAF_OUTLINE = rgbOf("#1f4033");
const PLANT_OUTLINE = rgbOf("#2b4a33");
const STONE_OUTLINE = rgbOf("#3d3a40");
const BARK = ["#4d3328", "#6f4b36", "#936847", "#b68a5f"] as const;
const BIRCH = ["#5d5a58", "#a9a294", "#d8d1bf", "#f3eedd"] as const;

export interface ThingPicture {
    readonly name: string;
    readonly low?: Picture;
    readonly high?: Picture;
    readonly footPx: number;
    readonly highFootPx?: number;
    readonly spreadPx: number;
    readonly sways?: boolean;
    readonly stands?: boolean;
}

function trunk(widthPx: number, heightPx: number, colors: readonly HexColorText[], shadowX: number, shadowY: number): Paper {
    const paper = new Paper(shadowX * 2 + 8, heightPx + shadowY + 4), middle = paper.widthPx / 2, foot = heightPx + 2, tones = colors.map(rgbOf);
    paper.ellipse(middle + 4, foot, shadowX, shadowY, SHADE_RGB, SHADE_ALPHA);
    for (let y = 0; y <= foot; y++) {
        const spread = Math.max(0, y - foot + 8), half = widthPx / 2 + spread * spread * 0.11;
        for (let x = -Math.ceil(half) - 1; x <= half + 1; x++) {
            const across = (x + half) / (2 * half), grain = hashed(Math.floor((x + 40) / 2), Math.floor(y / 7), 3) - 0.5;
            const isOutline = x < -half || x > half, tone = across < 0.18 ? 2 : across < 0.42 ? 3 : across < 0.74 ? 2 : 1;
            paper.put(middle + x, y, isOutline ? tones[0] : tones[Math.max(0, Math.min(3, tone + Math.round(grain * 1.4)))]);
        }
    }
    return paper;
}

function crown(seed: number, radiusX: number, radiusY: number, count: number, ballRadius: number, colors: FoliageColors, fruitOrNone?: HexColorText): Paper {
    const random = new Random(seed), margin = Math.ceil(ballRadius * 0.6) + 2, paper = new Paper(2 * (radiusX + margin), 2 * (radiusY + margin));
    paintLeaves(paper, crownBalls(random, radiusX + margin, radiusY + margin, radiusX, radiusY, count, ballRadius), colors, seed);
    if (fruitOrNone !== undefined) for (let fruit = 0; fruit < 16; fruit++) {
        const angle = random.next() * 2 * Math.PI, reach = Math.sqrt(random.next()) * 0.85, x = Math.round(radiusX + margin + Math.cos(angle) * radiusX * reach), y = Math.round(radiusY + margin + Math.sin(angle) * radiusY * reach);
        paper.rect(x, y, 4, 4, rgbOf("#6b2f35")).rect(x, y, 3, 3, rgbOf(fruitOrNone)).put(x, y, rgbOf("#ffffff"), 150);
    }
    return paper.outline(LEAF_OUTLINE);
}

function pineCrown(seed: number, widthPx: number, heightPx: number): Paper {
    const paper = new Paper(widthPx + 12, heightPx + 10), random = new Random(seed), balls: LeafBall[] = [], layers = 6;
    for (let layer = 0; layer < layers; layer++) {
        const share = (layer + 1) / layers, y = Math.round(8 + share * (heightPx - 16)), half = share * widthPx * 0.42, count = 2 + layer * 2;
        for (let index = 0; index < count; index++) balls.push({x: Math.round(widthPx / 2 + 6 + (index / (count - 1) * 2 - 1) * half), y: y + Math.round((Math.abs(index / (count - 1) * 2 - 1)) * 5), radius: random.between(8, 10.5) - (1 - share) * 2});
    }
    paintLeaves(paper, balls, PINE_LEAVES, seed);
    return paper.outline(rgbOf("#163634"));
}

function bush(seed: number, radiusX: number, colors: FoliageColors, dots?: HexColorText): Paper {
    const random = new Random(seed), radiusY = Math.round(radiusX * 0.62), paper = new Paper(radiusX * 2 + 16, radiusY * 2 + 16), x = radiusX + 8, y = radiusY + 6;
    const leaves = new Paper(paper.widthPx, paper.heightPx);
    paintLeaves(leaves, crownBalls(random, x, y, radiusX, radiusY, 7, radiusX * 0.44), colors, seed);
    if (dots !== undefined) for (let dot = 0; dot < 11; dot++) leaves.rect(Math.round(x + random.between(-0.7, 0.7) * radiusX), Math.round(y + random.between(-0.6, 0.5) * radiusY), 3, 3, rgbOf(dots)).put(Math.round(x), y, rgbOf("#ffffff"));
    return paper.ellipse(x + 3, y + radiusY * 0.75, radiusX, radiusY * 0.5, SHADE_RGB, SHADE_ALPHA).paste(leaves.outline(LEAF_OUTLINE), 0, 0);
}

function fern(seed: number): Paper {
    const paper = new Paper(36, 28), tones = [rgbOf("#2c6b41"), rgbOf("#4b9a4c"), rgbOf("#82c163")];
    for (let frond = 0; frond < 7; frond++) {
        const angle = -Math.PI * (0.06 + frond / 6 * 0.88), length = 12 + hashed(frond, 1, seed) * 4;
        for (let step = 0; step < length; step++) {
            const x = 18 + Math.cos(angle) * step, y = 22 + Math.sin(angle) * step + step * step * 0.035, leaf = Math.max(1, 4 - Math.abs(step - 5) * 0.45);
            for (let side = -leaf; side <= leaf; side++) paper.put(x + Math.sin(angle) * side * 0.5, y + side * 0.8, tones[side < 0 ? 2 : step % 2 === 0 ? 1 : 0]);
        }
    }
    return paper.outline(PLANT_OUTLINE);
}

function grassTuft(seed: number, light: HexColorText, dark: HexColorText, heightPx: number, tipOrNone?: HexColorText): Paper {
    const paper = new Paper(26, heightPx + 6), blades = 7;
    for (let blade = 0; blade < blades; blade++) {
        const lean = (blade - (blades - 1) / 2) * 0.55, length = heightPx * (0.65 + hashed(blade, 2, seed) * 0.35);
        for (let step = 0; step < length; step++) paper.rect(13 + (blade - 3) * 1.4 + lean * step * step / heightPx * 0.8, heightPx + 3 - step, step < length * 0.5 ? 2 : 1, 1, rgbOf(blade % 2 === 0 ? light : dark));
        if (tipOrNone !== undefined) paper.rect(13 + (blade - 3) * 1.4 + lean * length * length / heightPx * 0.8 - 1, heightPx + 2 - length, 2, 4, rgbOf(tipOrNone));
    }
    return paper;
}

function flowers(seed: number, petal: HexColorText, middle: HexColorText, count: number): Paper {
    const paper = new Paper(34, 30), random = new Random(seed), heads: (readonly [number, number])[] = [];
    for (let flower = 0; flower < count; flower++) heads.push([5 + random.indexBelow(24), 7 + random.indexBelow(17)]);
    heads.sort((a, b) => a[1] - b[1]);
    for (const [x, y] of heads) {
        paper.rect(x, y, 1, 5, rgbOf("#3f8240")).put(x - 1, y + 4, rgbOf("#5fa348")).put(x + 1, y + 3, rgbOf("#5fa348"));
        paper.rect(x - 2, y - 1, 5, 2, rgbOf(petal)).rect(x - 1, y - 2, 3, 4, rgbOf(petal)).rect(x - 2, y + 1, 5, 1, rgbOf("#3a6a3c"), 110).rect(x, y - 1, 1, 1, rgbOf(middle)).put(x - 1, y - 2, rgbOf("#ffffff"), 130);
    }
    return paper;
}

function rocks(seed: number, sizePx: number, colors: readonly [HexColorText, HexColorText, HexColorText], top: StoneTop): Paper {
    const random = new Random(seed), paper = new Paper(sizePx * 2 + 12, Math.round(sizePx * 1.4) + 12), [light, base, dark] = colors.map(rgbOf), stones = [[0, 0, 1], [0.62, 0.26, 0.55], [-0.66, 0.3, 0.42]] as const;
    paper.ellipse(sizePx + 9, sizePx * 1.15 + 3, sizePx * 0.98, sizePx * 0.34, SHADE_RGB, SHADE_ALPHA);
    const body = new Paper(paper.widthPx, paper.heightPx);
    for (const [right, down, scale] of stones) {
        const radiusX = sizePx * 0.68 * scale, radiusY = sizePx * 0.56 * scale, x = sizePx + 6 + right * sizePx, y = sizePx * 0.68 + 3 + down * sizePx, bite = random.next() * 9;
        for (let dy = -radiusY; dy <= radiusY; dy++) for (let dx = -radiusX; dx <= radiusX; dx++) {
            const angle = Math.atan2(dy, dx), edge = 0.9 + Math.sin(Math.round(angle * 1.6 + bite) * 2.1) * 0.1;
            if ((dx / radiusX) ** 2 + (dy / radiusY) ** 2 > edge) continue;
            const facet = dy / radiusY * 0.9 + dx / radiusX * 0.35;
            body.put(x + dx, y + dy, top === StoneTop.Mossy && facet < -0.42 ? rgbOf(hashed(Math.round(x + dx) >> 1, Math.round(y + dy) >> 1, seed) > 0.5 ? "#7fae4c" : "#5f9443") : facet < -0.35 ? light : facet < 0.35 ? base : dark);
        }
        body.outline(STONE_OUTLINE);
    }
    return paper.paste(body, 0, 0);
}

function mushrooms(seed: number, cap: HexColorText, capDark: HexColorText): Paper {
    const paper = new Paper(34, 30);
    for (const [x, y, size] of [[11, 18, 7], [23, 21, 5], [18, 11, 4]] as const) {
        paper.rect(x - 2, y, 4, size, rgbOf("#f0e3c8")).rect(x + 1, y, 1, size, rgbOf("#c9b595"));
        for (let dy = -size; dy <= 1; dy++) for (let dx = -size; dx <= size; dx++) if ((dx / size) ** 2 + (dy / size) ** 2 <= 1) paper.put(x + dx, y + dy, rgbOf(dy > -2 ? capDark : cap));
        for (let dot = 0; dot < 3; dot++) paper.rect(x - size / 2 + dot * size * 0.45, y - 3 - hashed(dot, x, seed) * size * 0.4, 2, 2, rgbOf("#fff4dc"));
    }
    return paper.outline(rgbOf("#4a2c30"));
}

function log(seed: number): Picture {
    const wood = shaded("#b68a5f", "#8a5f42", "#5d3f2f"), cut = shaded("#f0cf9a", "#d9ab6f", "#a87946"), moss = shaded("#a6cc62", "#77a848", "#4f8040");
    return new Paper(72, 36).ellipse(38, 27, 33, 7, SHADE_RGB, SHADE_ALPHA).paste(new Canvas(72, 36).layer(layer => layer.limb([[14, 18 + seed % 3], [58, 18]], 17, wood)).layer(layer => layer.ellipse(13, 18 + seed % 3, 7, 8, cut)).detail(layer => layer.ellipse(13, 18 + seed % 3, 4, 5, wood).ellipse(13, 18 + seed % 3, 2, 3, cut)).layer(layer => layer.ellipse(40, 11, 11, 4, moss)).outline(), 0, 0);
}

function stump(): Picture {
    const wood = shaded("#b68a5f", "#8a5f42", "#5d3f2f"), cut = shaded("#f0cf9a", "#d9ab6f", "#a87946");
    return new Paper(40, 34).ellipse(22, 26, 16, 6, SHADE_RGB, SHADE_ALPHA).paste(new Canvas(40, 34).layer(layer => layer.rect(9, 13, 20, 13, wood).ellipse(19, 26, 13, 4, wood)).layer(layer => layer.ellipse(19, 12, 11, 7, cut)).detail(layer => layer.ellipse(19, 12, 7, 4, wood).ellipse(19, 12, 5, 3, cut)).outline(), 0, 0);
}

function reeds(seed: number): Paper {
    const paper = new Paper(36, 48);
    for (let reed = 0; reed < 8; reed++) {
        const x = 6 + reed * 3.2, height = 24 + hashed(reed, 4, seed) * 16, lean = (reed - 4) * 0.1;
        for (let step = 0; step < height; step++) paper.rect(x + lean * step * 0.4, 45 - step, step < height * 0.6 ? 2 : 1, 1, rgbOf(reed % 2 === 0 ? "#7fae4f" : "#578b45"));
        if (reed % 2 === 0) paper.rect(x + lean * height * 0.4 - 1, 45 - height, 3, 8, rgbOf("#8a5a38")).put(x + lean * height * 0.4 - 1, 46 - height, rgbOf("#b98555"));
    }
    return paper.outline(PLANT_OUTLINE);
}

function crop(kind: "cabbage" | "wheat" | "pumpkin", seed: number): Paper {
    const paper = new Paper(34, 34);
    paper.ellipse(18, 26, 12, 5, SHADE_RGB, SHADE_ALPHA);
    if (kind === "cabbage") {
        const leaves = new Paper(34, 34);
        paintLeaves(leaves, [{x: 10, y: 20, radius: 7}, {x: 24, y: 20, radius: 7}, {x: 17, y: 24, radius: 8}, {x: 17, y: 16, radius: 9}], ["#3c7a4c", "#5aa05a", "#86c26a", "#b2dc86", "#dcf2b0"], seed);
        return paper.paste(leaves.outline(PLANT_OUTLINE), 0, 0);
    }
    if (kind === "pumpkin") {
        const orange = shaded("#ffc36a", "#ef8d2f", "#b75f1f"), vine = shaded("#9fce62", "#5f9c48", "#3d7440");
        return paper.paste(new Canvas(34, 34).layer(layer => layer.ellipse(9, 24, 6, 4, vine).ellipse(27, 14, 5, 4, vine)).layer(layer => layer.ellipse(13, 19, 7, 7, orange)).layer(layer => layer.ellipse(23, 19, 7, 7, orange)).layer(layer => layer.ellipse(18, 20, 6, 8, orange)).layer(layer => layer.rect(17, 9, 3, 5, vine)).outline(), 0, 0);
    }
    for (let stalk = 0; stalk < 9; stalk++) {
        const x = 4 + stalk * 3.2, top = 6 + hashed(stalk, 5, seed) * 7;
        paper.rect(x, top, 1, 27 - top, rgbOf("#c59b3e")).rect(x - 1, top, 3, 8, rgbOf(stalk % 2 === 0 ? "#f3d068" : "#dcae48")).put(x - 1, top + 2, rgbOf("#a87f2f")).put(x + 1, top + 5, rgbOf("#a87f2f")).put(x, top - 2, rgbOf("#f7e08e"));
    }
    return paper;
}

function lilies(): Paper {
    const paper = new Paper(40, 24);
    for (const [x, y, radius] of [[11, 11, 8], [27, 15, 7], [25, 6, 5]] as const) {
        paper.ellipse(x + 1, y + 1, radius, radius * 0.6, rgbOf("#2c6d86"), 130).ellipse(x, y, radius, radius * 0.6, rgbOf("#3f8f52")).ellipse(x - 1, y - 1, radius - 2, radius * 0.6 - 1.4, rgbOf("#62b35c")).rect(x, y, radius, 1, rgbOf("#469fbd"));
    }
    return paper.rect(8, 7, 5, 3, rgbOf("#ffd3e3")).rect(9, 5, 3, 3, rgbOf("#fff0f4")).rect(10, 7, 1, 2, rgbOf("#f5c431"));
}

function looseCog(seed: number, radius: number): Picture {
    const metal = seed % 2 === 0 ? BRASS : STEEL, size = radius * 2 + 12, middle = size / 2;
    const cog = new Canvas(size, size).layer(layer => layer.fill((x, y) => {
        const dx = x - middle, dy = (y - middle) * 1.35, distance = Math.hypot(dx, dy);
        return distance < radius && distance > radius * 0.34 && (distance < radius * 0.8 || Math.cos(Math.atan2(dy, dx) * 8 + seed) > -0.1);
    }, metal)).outline();
    return new Paper(size + 4, size).ellipse(middle + 3, middle + radius * 0.45, radius, radius * 0.5, SHADE_RGB, SHADE_ALPHA).paste(cog, 0, 0);
}

function scrapBit(seed: number): Picture {
    return new Paper(48, 36).ellipse(25, 26, 19, 7, SHADE_RGB, SHADE_ALPHA).paste(new Canvas(48, 36)
        .layer(layer => layer.limb([[8, 24], [36, 12 + seed % 5]], 6, seed % 2 === 0 ? STEEL : RED_PAINT))
        .layer(layer => layer.rect(14, 15, 15, 11, seed % 2 === 0 ? RED_PAINT : DARK_STEEL))
        .layer(layer => layer.ellipse(33, 23, 7, 6, BRASS).ellipse(33, 23, 3, 2, DARK_STEEL)).outline(), 0, 0);
}

function glowCaps(seed: number): Paper {
    const paper = new Paper(40, 36);
    paper.ellipse(20, 24, 19, 11, rgbOf("#5ff0d0"), 34).ellipse(20, 24, 13, 7, rgbOf("#5ff0d0"), 40);
    for (const [x, y, size] of [[12, 20, 6], [25, 23, 5], [20, 13, 4]] as const) {
        paper.rect(x - 1, y, 3, size + 2, rgbOf("#c8f5e6"));
        for (let dy = -size; dy <= 1; dy++) for (let dx = -size; dx <= size; dx++) if ((dx / size) ** 2 + (dy / size) ** 2 <= 1) paper.put(x + dx, y + dy, rgbOf(dy > -2 ? "#2aa89a" : hashed(dx >> 1, dy >> 1, seed) > 0.8 ? "#ffffff" : "#6ff2d2"));
    }
    return paper;
}

function lampPost(): Picture {
    return new Canvas(28, 64).layer(layer => layer.rect(12, 20, 4, 38, DARK_STEEL).rect(8, 56, 12, 5, DARK_STEEL)).layer(layer => layer.ellipse(14, 14, 8, 9, LAMP_GLASS)).layer(layer => layer.rect(6, 4, 16, 4, BRASS).rect(8, 21, 12, 3, BRASS)).outline();
}

function lampGlow(): Paper {
    const paper = new Paper(224, 144);
    for (const [radiusX, radiusY, alpha] of [[110, 70, 20], [84, 54, 24], [58, 37, 30], [34, 22, 38]] as const) for (let y = 0; y < 144; y++) for (let x = 0; x < 224; x++) {
        const edge = ((x + 0.5 - 112) / radiusX) ** 2 + ((y + 0.5 - 74) / radiusY) ** 2;
        if (edge < 1 - hashed(x >> 1, y >> 1, radiusX) * 0.14) {
            const before = paper.alphaAt(x, y);
            paper.clear(x, y).put(x, y, rgbOf("#ffc873"), before + alpha);
        }
    }
    return paper;
}

function flax(seed: number, stem: HexColorText, tip: HexColorText, bloom: HexColorText): Paper {
    const paper = new Paper(36, 42);
    paper.ellipse(19, 36, 14, 5, SHADE_RGB, SHADE_ALPHA);
    for (let stalk = 0; stalk < 8; stalk++) {
        const x = 5 + stalk * 3.5, height = 20 + hashed(stalk, 6, seed) * 11, lean = (stalk - 3.5) * 0.09;
        for (let step = 0; step < height; step++) paper.rect(x + lean * step, 36 - step, step < height * 0.5 ? 2 : 1, 1, rgbOf(stalk % 2 === 0 ? stem : tip));
        paper.ellipse(x + lean * height + 0.5, 36 - height, 3, 3, rgbOf(bloom)).rect(x + lean * height - 1, 34 - height, 2, 2, rgbOf("#ffffff"), 170);
    }
    return paper.outline(PLANT_OUTLINE);
}

function veined(stone: Paper, seed: number, vein: HexColorText, shine: HexColorText, look: Vein): Paper {
    const paper = new Paper(stone.widthPx, stone.heightPx + 12).paste(stone, 0, 12);
    for (let vertex = 0; vertex < 7; vertex++) {
        const x = Math.round(stone.widthPx * (0.24 + hashed(vertex, 1, seed) * 0.5)), y = Math.round(12 + stone.heightPx * (0.16 + hashed(vertex, 2, seed) * 0.42));
        if (stone.alphaAt(x, y - 12) < 255) continue;
        if (look === Vein.Crystals) for (let step = 0; step < 15; step++) paper.rect(x - Math.ceil((15 - step) / 4), y - step, Math.ceil((15 - step) / 2), 1, rgbOf(vein)).rect(x - Math.ceil((15 - step) / 4), y - step, Math.max(1, Math.ceil((15 - step) / 6)), 1, rgbOf(shine));
        else paper.ellipse(x, y, 5, 3.4, rgbOf(STONE_SEAM)).ellipse(x, y, 4, 2.6, rgbOf(vein)).rect(x - 2, y - 2, 3, 1, rgbOf(shine));
    }
    return paper;
}

function stoneStack(light: HexColorText, base: HexColorText, dark: HexColorText): Paper {
    const paper = new Paper(60, 54);
    paper.ellipse(32, 45, 27, 7, SHADE_RGB, SHADE_ALPHA);
    for (const [left, top, width, height] of [[6, 26, 24, 18], [29, 28, 24, 16], [15, 12, 27, 17]] as const) paper.rect(left, top, width, height, rgbOf("#3d3a40")).rect(left + 1, top + 1, width - 2, height - 2, rgbOf(base)).rect(left + 1, top + 1, width - 2, 5, rgbOf(light)).rect(left + 1, top + height - 4, width - 2, 3, rgbOf(dark)).rect(left + width - 7, top + 8, 4, 1, rgbOf(dark));
    return paper;
}

const STONE_SEAM = "#3a2320";

function warnPost(): Paper {
    const paper = new Paper(36, 72);
    paper.ellipse(19, 64, 13, 5, SHADE_RGB, SHADE_ALPHA).rect(14, 18, 8, 46, rgbOf("#2a1a1e"));
    for (let stripe = 0; stripe < 6; stripe++) paper.rect(15, 19 + stripe * 7, 6, 7, rgbOf(stripe % 2 === 0 ? "#f4ead8" : "#d8362b")).rect(15, 19 + stripe * 7, 2, 7, rgbOf(stripe % 2 === 0 ? "#ffffff" : "#ff7460"));
    paper.ellipse(18, 11, 11, 10, rgbOf("#2a1a1e")).ellipse(18, 11, 9.5, 8.5, rgbOf("#ff4a34")).ellipse(16, 9, 5, 4, rgbOf("#ffc2a0"));
    return paper;
}

function deadTree(): Picture {
    const wood = shaded("#8a7272", "#5d4a4e", "#3b2d33");
    return new Paper(76, 92).ellipse(40, 82, 24, 7, SHADE_RGB, SHADE_ALPHA).paste(new Canvas(76, 92).layer(layer => layer.limb([[38, 82], [37, 52], [40, 30]], 11, wood).limb([[37, 54], [20, 38], [13, 18]], 6, wood).limb([[39, 42], [56, 28], [62, 10]], 6, wood).limb([[40, 30], [36, 12]], 5, wood).limb([[22, 40], [8, 36]], 4, wood).limb([[56, 28], [68, 28]], 4, wood)).outline(), 0, 0);
}

function thorns(seed: number): Paper {
    const paper = new Paper(44, 32);
    for (let arch = 0; arch < 5; arch++) {
        const left = 3 + arch * 6, width = 15 + hashed(arch, 1, seed) * 8, height = 11 + hashed(arch, 2, seed) * 9;
        for (let step = 0; step <= 30; step++) {
            const x = left + width * step / 30, y = 27 - Math.sin(step / 30 * Math.PI) * height;
            paper.rect(x, y, 2, 2, rgbOf("#6b2b36"));
            if (step % 6 === 3) paper.rect(x, y - 2, 1, 2, rgbOf("#e0705a"));
        }
    }
    return paper.outline(rgbOf("#2a1520"));
}

const TREES: readonly (readonly [name: string, seed: number, radiusX: number, radiusY: number, count: number, ball: number, colors: FoliageColors, bark: readonly HexColorText[], fruit?: HexColorText])[] = [
    ["oakWide", 3, 48, 36, 10, 19, OAK_LEAVES, BARK],
    ["oakTall", 5, 38, 42, 9, 18, OAK_LEAVES, BARK],
    ["oakDeep", 7, 46, 38, 10, 19, DEEP_LEAVES, BARK],
    ["oakOld", 9, 56, 44, 12, 21, DEEP_LEAVES, BARK],
    ["oakAncient", 10, 72, 56, 15, 25, ["#1d4a3f", "#2b6b4a", "#4a8f4c", "#86b64f", "#d3dc6a"], BARK],
    ["birch", 11, 30, 38, 8, 15, LIME_LEAVES, BIRCH],
    ["amber", 13, 40, 36, 9, 17, AMBER_LEAVES, BARK],
    ["apple", 15, 36, 30, 8, 16, LIME_LEAVES, BARK, "#e5483c"],
    ["blossom", 17, 40, 34, 9, 17, ROSE_LEAVES, BARK],
];

export function thingPictures(): ThingPicture[] {
    const tree = ([name, seed, radiusX, radiusY, count, ball, colors, bark, fruit]: typeof TREES[number]): ThingPicture => ({name, low: trunk(radiusX > 60 ? 25 : radiusX > 50 ? 17 : 12, 40, bark, Math.round(radiusX * 0.82), 13), high: crown(seed, radiusX, radiusY, count, ball, colors, fruit), footPx: 22, highFootPx: -12, spreadPx: 12, sways: true, stands: true});
    const low = (name: string, picture: Picture, spreadPx: number, footPx = Math.round(picture.heightPx / 2)): ThingPicture => ({name, low: picture, footPx, spreadPx});
    const standing = (...picture: Parameters<typeof low>): ThingPicture => ({...low(...picture), stands: true});
    return [
        ...TREES.map(tree),
        {name: "pine", low: trunk(9, 26, BARK, 26, 10), high: pineCrown(21, 62, 88), footPx: 20, highFootPx: 0, spreadPx: 12, sways: true, stands: true},
        {name: "pineSmall", low: trunk(7, 20, BARK, 19, 8), high: pineCrown(23, 44, 62), footPx: 18, highFootPx: 0, spreadPx: 14, sways: true, stands: true},
        low("bushRound", bush(31, 19, OAK_LEAVES), 10), low("bushDeep", bush(33, 21, DEEP_LEAVES), 10), low("bushBerry", bush(35, 18, OAK_LEAVES, "#e5483c"), 8), low("bushGold", bush(37, 17, LIME_LEAVES, "#ffdf5a"), 8), low("bushRose", bush(39, 17, ROSE_LEAVES), 8), low("bushAmber", bush(40, 17, AMBER_LEAVES), 10),
        low("fern", fern(1), 16), low("fernWide", fern(2), 16),
        low("tuft", grassTuft(1, "#a5d86a", "#5f9f45", 12), 22), low("tuftTall", grassTuft(2, "#9bd062", "#529344", 17), 20), low("tuftDry", grassTuft(3, "#bccfae", "#6f8b73", 17), 22), low("tuftSeed", grassTuft(4, "#a8bf9f", "#66836b", 20, "#e9efdd"), 20), low("tuftDeep", grassTuft(5, "#6fa858", "#376f40", 14), 22), low("heatherTuft", grassTuft(6, "#8aa283", "#5f7a66", 13, "#b48ad0"), 20),
        low("daisies", flowers(1, "#ffffff", "#f5c431", 6), 14), low("poppies", flowers(2, "#f0563f", "#4a2030", 5), 14), low("bluebells", flowers(3, "#7f8cf0", "#d9dcff", 7), 14), low("buttercups", flowers(4, "#ffd84a", "#e08a1e", 7), 14), low("pinks", flowers(5, "#f58fc0", "#fff0c0", 6), 14),
        low("stone", rocks(1, 15, ["#d5cfc2", "#a9a397", "#7b766f"], StoneTop.Bare), 12), low("stoneMossy", rocks(2, 17, ["#c5c5b2", "#98998a", "#6c6e66"], StoneTop.Mossy), 12), low("stonePale", rocks(3, 16, ["#d3d8db", "#a2a9ae", "#737b83"], StoneTop.Bare), 12), low("stoneDark", rocks(4, 15, ["#75647c", "#564760", "#3a2f43"], StoneTop.Bare), 12),
        standing("boulder", rocks(5, 28, ["#d5cfc2", "#a9a397", "#7b766f"], StoneTop.Mossy), 4, 30), standing("boulderPale", rocks(6, 28, ["#d3d8db", "#a2a9ae", "#737b83"], StoneTop.Bare), 4, 30), standing("boulderDark", rocks(7, 27, ["#75647c", "#564760", "#3a2f43"], StoneTop.Bare), 4, 30),
        low("toadstools", mushrooms(1, "#e8503f", "#b2352f"), 12), low("browncaps", mushrooms(2, "#c98b52", "#99623a"), 12), low("glowcaps", glowCaps(1), 12),
        low("log", log(1), 8), low("stump", stump(), 10), low("reeds", reeds(1), 10, 20), low("reedsThin", reeds(2), 10, 20), low("lilies", lilies(), 10),
        low("cabbage", crop("cabbage", 1), 3), low("wheat", crop("wheat", 1), 4), low("wheatTall", crop("wheat", 2), 4), low("pumpkin", crop("pumpkin", 1), 4),
        low("cogBrass", looseCog(2, 13), 12), low("cogSteel", looseCog(3, 17), 12), low("scrapRed", scrapBit(1), 12), low("scrapSteel", scrapBit(2), 12),
        low("flax", flax(1, "#5f9f58", "#8fc770", "#6f8df2"), 12), low("flaxDeep", flax(2, "#3f7d55", "#5fa066", "#e8f0ff"), 12), low("flaxGold", flax(3, "#5f8069", "#8aa98a", "#c79af0"), 12),
        standing("stoneStack", stoneStack("#d5cfc2", "#a9a397", "#7b766f"), 4, 26), standing("stoneStackPale", stoneStack("#dfe4e6", "#b0b7bc", "#7f888f"), 4, 26),
        standing("oreCopper", veined(rocks(8, 28, ["#75647c", "#564760", "#3a2f43"], StoneTop.Bare), 8, "#e8833f", "#ffd09a", Vein.Spots), 4, 30), standing("oreCopperPale", veined(rocks(9, 28, ["#d3d8db", "#a2a9ae", "#737b83"], StoneTop.Bare), 9, "#d9702f", "#ffc08a", Vein.Spots), 4, 30), standing("oreCrystal", veined(rocks(10, 28, ["#75647c", "#564760", "#3a2f43"], StoneTop.Bare), 10, "#3ac9d6", "#d8ffff", Vein.Crystals), 4, 30),
        standing("warnPost", warnPost(), 0, 14), standing("deadTree", deadTree(), 6, 22), low("thorns", thorns(1), 12),
        standing("lampPost", lampPost(), 0, 14), {name: "lampGlow", low: lampGlow(), high: lampPost(), footPx: 72, highFootPx: 14, spreadPx: 0},
    ];
}

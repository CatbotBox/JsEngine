import {Random} from "../../../src/engine/math";
import type {Color, HexColorText} from "../../../src/engine/rendering";
import {mixedRgb} from "../../shopkeeper/art/ink";
import {cloudNoise, hashed} from "../../swarm/art/noise";
import {DEEP_LEAVES, paintLeaves} from "./foliage";
import {Paper, PaperEdge, rgbOf} from "./paper";

export const GROUND_PX = 256;
const CLOUD_PX = 64;
const CLOUD_OCTAVES = 3;
const SLAB_PX = 16;
const PLATE_PX = 32;
const FURROW_PX = 16;

interface Tones {
    readonly base: HexColorText;
    readonly light: HexColorText;
    readonly dark: HexColorText;
}

type Draw = (paper: Paper, random: Random) => void;

function cloudAt(x: number, y: number, sizePx: number, seed: number, stretchX = 1): number {
    return cloudNoise(x / (sizePx * stretchX), y / sizePx, GROUND_PX / (sizePx * stretchX), GROUND_PX / sizePx, CLOUD_OCTAVES, seed);
}

function ground(seed: number, draw: Draw): Paper {
    const paper = new Paper(GROUND_PX, GROUND_PX, PaperEdge.Wraps);
    draw(paper, new Random(seed));
    return paper;
}

function spotted(paper: Paper, {base, light, dark}: Tones, seed: number, strength: number, sizePx: number = CLOUD_PX): void {
    const middle = rgbOf(base), lighter = mixedRgb(middle, rgbOf(light), strength), darker = mixedRgb(middle, rgbOf(dark), strength);
    paper.each((x, y) => {
        const value = cloudAt(x >> 1 << 1, y >> 1 << 1, sizePx, seed) + (hashed(x >> 1, y >> 1, seed) - 0.5) * 0.06;
        return value > 0.58 ? lighter : value < 0.42 ? darker : middle;
    });
}

function scattered(random: Random, count: number, draw: (x: number, y: number, index: number) => void): void {
    for (let index = 0; index < count; index++) draw(random.indexBelow(GROUND_PX), random.indexBelow(GROUND_PX), index);
}

function tuft(paper: Paper, x: number, y: number, tip: Color, root: Color, isTall: boolean): void {
    paper.put(x, y, root).put(x, y - 1, tip).put(x, y - 2, tip).put(x - 2, y - 1, tip).put(x - 1, y, root).put(x + 2, y - 1, tip).put(x + 1, y, root);
    if (isTall) paper.put(x, y - 3, tip).put(x - 3, y - 2, tip).put(x + 3, y - 2, tip);
}

function grass(tones: Tones, seed: number, tufts: number, more: Draw = () => undefined): Paper {
    return ground(seed, (paper, random) => {
        spotted(paper, tones, seed, 0.45);
        const light = rgbOf(tones.light), dark = rgbOf(tones.dark);
        scattered(random, tufts, (x, y, index) => tuft(paper, x, y, index % 3 === 0 ? dark : light, dark, index % 4 === 0));
        scattered(random, tufts * 2, (x, y, index) => void paper.put(x, y, index % 2 === 0 ? light : dark).put(x, y + 1, index % 2 === 0 ? light : dark));
        more(paper, random);
    });
}

function flecks(colors: readonly HexColorText[], count: number): Draw {
    return (paper, random) => scattered(random, count, (x, y, index) => {
        const rgb = rgbOf(colors[index % colors.length]);
        paper.put(x, y, rgb).put(x + 1, y, rgb);
        if (index % 2 === 0) paper.put(x + 1, y - 1, rgb).put(x + 2, y - 1, rgb);
    });
}

function clover(color: HexColorText, count: number): Draw {
    return (paper, random) => scattered(random, count, (x, y) => {
        const rgb = rgbOf(color);
        for (const [dx, dy] of [[0, 0], [2, 0], [1, -2]]) paper.rect(x + dx, y + dy, 2, 2, rgb);
    });
}

function pebbles(paper: Paper, random: Random, count: number, top: HexColorText, side: HexColorText): void {
    scattered(random, count, (x, y, index) => {
        const width = 2 + index % 4;
        paper.rect(x, y, width, 2, rgbOf(top)).rect(x, y + 2, width, 1, rgbOf(side));
    });
}

function dirt(tones: Tones, seed: number, stones: number, more: Draw = () => undefined): Paper {
    return ground(seed, (paper, random) => {
        spotted(paper, tones, seed, 0.6, 32);
        const light = rgbOf(tones.light), dark = rgbOf(tones.dark);
        scattered(random, 260, (x, y, index) => void paper.rect(x, y, 2 + index % 5, 1, index % 2 === 0 ? light : dark));
        pebbles(paper, random, stones, tones.light, tones.dark);
        more(paper, random);
    });
}

function windGrass(tones: Tones, seed: number, more: Draw = () => undefined): Paper {
    return ground(seed, (paper, random) => {
        spotted(paper, tones, seed, 0.5);
        const light = rgbOf(tones.light), dark = rgbOf(tones.dark);
        scattered(random, 620, (x, y, index) => {
            const rgb = index % 3 === 0 ? dark : light, length = 4 + index % 4;
            for (let step = 0; step < length; step++) paper.put(x + step, y - Math.floor(step * step / (length * 1.6)) , rgb);
        });
        more(paper, random);
    });
}

function slabbed(tones: Tones, joint: HexColorText, seed: number, more: Draw = () => undefined): Paper {
    return ground(seed, (paper, random) => {
        const jointRgb = rgbOf(joint), base = rgbOf(tones.base), light = rgbOf(tones.light), dark = rgbOf(tones.dark);
        paper.rect(0, 0, GROUND_PX, GROUND_PX, jointRgb);
        for (let row = 0; row < GROUND_PX / SLAB_PX; row++) for (let left = 0; left < GROUND_PX;) {
            const width = Math.min(GROUND_PX - left, random.next() < 0.35 ? 2 * SLAB_PX : SLAB_PX), top = row * SLAB_PX, tone = random.next(), face = mixedRgb(base, tone < 0.5 ? dark : light, Math.abs(tone - 0.5) * 0.7);
            paper.rect(left + 1, top + 1, width - 2, SLAB_PX - 2, face).rect(left + 2, top + 1, width - 4, 1, mixedRgb(face, light, 0.7)).rect(left + 1, top + 2, 1, SLAB_PX - 4, mixedRgb(face, light, 0.5));
            paper.rect(left + 2, top + SLAB_PX - 2, width - 4, 1, mixedRgb(face, dark, 0.8));
            for (const x of [left + 1, left + width - 2]) for (const y of [top + 1, top + SLAB_PX - 2]) paper.put(x, y, jointRgb);
            for (let chip = 0; chip < 2; chip++) paper.rect(left + 3 + random.indexBelow(width - 7), top + 3 + random.indexBelow(SLAB_PX - 7), 1 + random.indexBelow(3), 1, chip === 0 ? dark : light);
            left += width;
        }
        more(paper, random);
    });
}

function mossyJoints(color: HexColorText, light: HexColorText, share: number, seed: number): Draw {
    return paper => {
        const moss = rgbOf(color), tip = rgbOf(light);
        for (let y = 0; y < GROUND_PX; y++) for (let x = 0; x < GROUND_PX; x++) {
            const fromJoint = Math.min(x % SLAB_PX, SLAB_PX - 1 - x % SLAB_PX, y % SLAB_PX, SLAB_PX - 1 - y % SLAB_PX), value = cloudAt(x >> 1 << 1, y >> 1 << 1, 32, seed) + (hashed(x >> 1, y >> 1, seed) - 0.5) * 0.16;
            if (value > 1 - share + fromJoint * 0.045) paper.put(x, y, hashed(x >> 1, y, seed + 1) > 0.7 ? tip : moss);
        }
    };
}

function plated(tones: Tones, seam: HexColorText, rivet: HexColorText, seed: number, more: Draw = () => undefined): Paper {
    return ground(seed, (paper, random) => {
        const base = rgbOf(tones.base), light = rgbOf(tones.light), dark = rgbOf(tones.dark);
        for (let row = 0; row < GROUND_PX / PLATE_PX; row++) for (let left = 0; left < GROUND_PX;) {
            const width = Math.min(GROUND_PX - left, random.next() < 0.4 ? 2 * PLATE_PX : PLATE_PX), top = row * PLATE_PX, face = mixedRgb(base, random.next() < 0.5 ? dark : light, random.next() * 0.35), isRidged = random.next() < 0.22;
            paper.rect(left, top, width, PLATE_PX, rgbOf(seam)).rect(left + 1, top + 1, width - 1, PLATE_PX - 1, mixedRgb(face, light, 0.8)).rect(left + 2, top + 2, width - 2, PLATE_PX - 2, face);
            if (isRidged) for (let y = 6; y < PLATE_PX - 5; y += 5) for (let x = 6; x < width - 7; x += 8) paper.rect(left + x + (y % 2) * 4, top + y, 4, 1, light).rect(left + x + (y % 2) * 4, top + y + 1, 4, 1, dark);
            for (const x of [left + 4, left + width - 5]) for (const y of [top + 4, top + PLATE_PX - 5]) paper.rect(x, y, 2, 2, rgbOf(rivet)).put(x, y, light);
            left += width;
        }
        more(paper, random);
    });
}

function stained(color: HexColorText, edge: HexColorText, share: number, seed: number): Draw {
    return paper => {
        for (let y = 0; y < GROUND_PX; y++) for (let x = 0; x < GROUND_PX; x++) {
            const value = cloudAt(x >> 1 << 1, y >> 1 << 1, 32, seed) + (hashed(x >> 1, y >> 1, seed) - 0.5) * 0.12;
            if (value > 1 - share) paper.put(x, y, rgbOf(value > 1 - share + 0.05 ? color : edge), 150);
        }
    };
}

function water(): Paper {
    return ground(31, (paper, random) => {
        spotted(paper, {base: "#469fbd", light: "#5bb4cb", dark: "#3a8cad"}, 31, 0.8);
        scattered(random, 90, (x, y, index) => {
            const length = 5 + index % 9, rgb = rgbOf(index % 3 === 0 ? "#b4e9ec" : "#78cbd9");
            paper.rect(x, y, length, 1, rgb).rect(x + 2, y + 1, length - 3, 1, rgbOf("#3a8cad"));
        });
    });
}

const MIST_PX = 512;
const MIST_STRETCH = 2;
const MIST_TONES: readonly HexColorText[] = ["#434d57", "#4b5660", "#54606a", "#5e6a73", "#69757d", "#758087"];

function gorgeMist(seed: number): Paper {
    const tones = MIST_TONES.map(rgbOf), sizes = [[128, 3], [64, 2]] as const;
    return new Paper(MIST_PX, MIST_PX).each((x, y) => {
        const atX = x >> 1 << 1, atY = y >> 1 << 1;
        let value = (hashed(x >> 1, y >> 1, seed) - 0.5) * 0.07;
        for (const [sizePx, weight] of sizes) value += cloudNoise(atX / (sizePx * MIST_STRETCH), atY / sizePx, MIST_PX / (sizePx * MIST_STRETCH), MIST_PX / sizePx, CLOUD_OCTAVES, seed + weight) * weight / 5;
        return tones[Math.max(0, Math.min(tones.length - 1, Math.floor((value - 0.3) / 0.4 * tones.length)))];
    });
}

function cracked(tones: Tones, crack: HexColorText, cellPx: number, seed: number): Paper {
    const cells = GROUND_PX / cellPx, pointIn = (column: number, row: number): readonly [number, number] => {
        const wrappedColumn = (column % cells + cells) % cells, wrappedRow = (row % cells + cells) % cells;
        return [(column + 0.15 + hashed(wrappedColumn, wrappedRow, seed) * 0.7) * cellPx, (row + 0.15 + hashed(wrappedColumn, wrappedRow, seed + 1) * 0.7) * cellPx];
    };
    const base = rgbOf(tones.base), light = rgbOf(tones.light), dark = rgbOf(tones.dark), crackRgb = rgbOf(crack);
    return ground(seed, (paper, random) => {
        paper.each((x, y) => {
            const column = Math.floor(x / cellPx), row = Math.floor(y / cellPx);
            let nearest = Infinity, second = Infinity, tone = 0;
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
                const [pointX, pointY] = pointIn(column + dx, row + dy), distance = Math.hypot(x - pointX, (y - pointY) * 1.3);
                if (distance < nearest) {
                    second = nearest;
                    nearest = distance;
                    tone = hashed((column + dx + cells) % cells, (row + dy + cells) % cells, seed + 2);
                } else if (distance < second) second = distance;
            }
            const edge = second - nearest;
            return edge < 1.6 ? crackRgb : edge < 3.4 ? mixedRgb(base, light, 0.8) : mixedRgb(base, tone < 0.5 ? dark : light, Math.abs(tone - 0.5) * 0.7);
        });
        scattered(random, 120, (x, y, index) => void paper.rect(x, y, 2 + index % 3, 1, index % 2 === 0 ? light : dark));
    });
}

function leafyTop(): Paper {
    return ground(41, (paper, random) => {
        paper.rect(0, 0, GROUND_PX, GROUND_PX, rgbOf(DEEP_LEAVES[0]));
        const balls = Array.from({length: 130}, () => ({x: random.indexBelow(GROUND_PX), y: random.indexBelow(GROUND_PX), radius: random.between(13, 21)})).sort((a, b) => a.y - b.y);
        paintLeaves(paper, balls, DEEP_LEAVES, 41);
        paintLeaves(paper, balls.slice(0, 30).map(ball => ({...ball, radius: ball.radius * 0.7})), DEEP_LEAVES, 77);
    });
}

function scrapTop(): Paper {
    const metals: readonly Tones[] = [{base: "#8d9a9b", light: "#bccaca", dark: "#5d6a6e"}, {base: "#a8643c", light: "#d08c58", dark: "#744029"}, {base: "#5b8a90", light: "#86b4b6", dark: "#3a5f67"}, {base: "#c9a04a", light: "#ecca78", dark: "#8d6c2f"}, {base: "#6f6268", light: "#94878c", dark: "#4b4048"}];
    return ground(43, (paper, random) => {
        spotted(paper, {base: "#6b4f45", light: "#82614f", dark: "#523b38"}, 43, 1, 16);
        scattered(random, 420, (x, y, index) => {
            const {base, light, dark} = metals[index % metals.length], width = 5 + random.indexBelow(12), height = 3 + random.indexBelow(7), outline = rgbOf("#33272c");
            if (index % 6 === 5) {
                paper.ellipse(x, y, 7, 6, outline).ellipse(x, y, 6, 5, rgbOf(base)).ellipse(x - 1, y - 1, 4, 3, rgbOf(light)).ellipse(x, y, 2.5, 2, outline);
                return;
            }
            const lean = index % 3 - 1;
            for (let column = 0; column < width; column++) {
                const drop = Math.round(column * lean * 0.4);
                paper.rect(x + column, y + drop - 1, 1, height + 2, outline).rect(x + column, y + drop, 1, height, rgbOf(base)).put(x + column, y + drop, rgbOf(light)).put(x + column, y + drop + height - 1, rgbOf(dark));
            }
        });
    });
}

function brickTop(tones: Tones, joint: HexColorText, seed: number): Paper {
    return ground(seed, (paper, random) => {
        paper.rect(0, 0, GROUND_PX, GROUND_PX, rgbOf(joint));
        for (let row = 0; row < GROUND_PX / 8; row++) for (let column = 0; column < GROUND_PX / 16; column++) {
            const left = column * 16 + row % 2 * 8, top = row * 8, face = mixedRgb(rgbOf(tones.base), rgbOf(random.next() < 0.5 ? tones.dark : tones.light), random.next() * 0.5);
            paper.rect(left, top, 15, 7, face).rect(left, top, 15, 1, mixedRgb(face, rgbOf(tones.light), 0.6));
        }
    });
}

function furrows(): Paper {
    return ground(47, (paper, random) => {
        const base = rgbOf("#8a5d3f"), light = rgbOf("#a87650"), dark = rgbOf("#6a442f");
        paper.each((x, y) => {
            const row = (y + Math.round(Math.sin(x / GROUND_PX * 2 * Math.PI * 3) * 1.4) + FURROW_PX) % FURROW_PX;
            return row < 3 ? dark : row < 5 ? mixedRgb(base, dark, 0.4) : row > 7 && row < 10 ? light : base;
        });
        scattered(random, 420, (x, y, index) => void paper.rect(x, y, 1 + index % 3, 1, index % 2 === 0 ? light : dark));
    });
}

const MEADOW: Tones = {base: "#7dba50", light: "#98ce62", dark: "#62a147"};
const LUSH: Tones = {base: "#68aa4b", light: "#86c15a", dark: "#4f9044"};
const FOREST: Tones = {base: "#568a48", light: "#6fa052", dark: "#417641"};
const LITTER: Tones = {base: "#7b7542", light: "#96894e", dark: "#5f6139"};
const HEATH: Tones = {base: "#84a185", light: "#a2ba9b", dark: "#6b8972"};
const HEATHER: Tones = {base: "#8f9d92", light: "#abb6a8", dark: "#76857c"};
const TRACK: Tones = {base: "#c79f6e", light: "#d9b584", dark: "#ab835a"};
const CINDER: Tones = {base: "#9c8b7e", light: "#b2a192", dark: "#847469"};
const PAVING: Tones = {base: "#c3bba6", light: "#dad3bf", dark: "#a69d8b"};
const PLATES: Tones = {base: "#9db4b3", light: "#bccfcc", dark: "#819b9d"};
const WORKS: Tones = {base: "#7e8e92", light: "#97a6a8", dark: "#68787e"};
const UNDER: Tones = {base: "#75606a", light: "#8a7379", dark: "#61505d"};
const UNDER_PLATES: Tones = {base: "#67808a", light: "#83999f", dark: "#526a76"};

export const GROUND_PICTURES: Readonly<Record<string, () => Paper>> = {
    meadow: () => grass(MEADOW, 11, 260, clover("#a9d873", 40)),
    meadowLush: () => grass(LUSH, 12, 380, clover("#8cc965", 130)),
    forestFloor: () => grass(FOREST, 13, 260, flecks(["#8a7a45", "#3b6b3d"], 120)),
    forestLitter: () => grass(LITTER, 14, 70, flecks(["#b07a3c", "#8c5a33", "#c99a4e", "#5b6b39"], 620)),
    heath: () => windGrass(HEATH, 15),
    heather: () => windGrass(HEATHER, 16, clover("#a8709f", 190)),
    track: () => dirt(TRACK, 17, 70),
    trackWorn: () => dirt({base: "#b68f62", light: "#cba578", dark: "#987450"}, 18, 150),
    field: furrows,
    cinder: () => dirt(CINDER, 19, 90, flecks(["#6f6158", "#bdab9a"], 160)),
    cinderRusty: () => dirt({base: "#a1785c", light: "#bb9070", dark: "#845e49"}, 20, 110, flecks(["#c07a47", "#6f4f42"], 220)),
    paving: () => slabbed(PAVING, "#8f8877", 21),
    pavingMossy: () => slabbed(PAVING, "#7c8260", 21, mossyJoints("#6fa04a", "#93bf5c", 0.56, 22)),
    plates: () => plated(PLATES, "#6d8689", "#71888b", 23),
    platesRusty: () => plated(PLATES, "#6d8689", "#71888b", 23, stained("#b3693c", "#c98a58", 0.52, 24)),
    worksFloor: () => plated(WORKS, "#55656c", "#586a70", 25),
    worksFloorWorn: () => plated(WORKS, "#55656c", "#586a70", 25, stained("#4c5158", "#5d6468", 0.46, 26)),
    underFloor: () => dirt(UNDER, 27, 80),
    underFloorWorn: () => dirt({base: "#6a5762", light: "#806a72", dark: "#574653"}, 28, 170),
    underPlates: () => plated(UNDER_PLATES, "#40565f", "#465d67", 29),
    water,
    mist: () => gorgeMist(37),
    leaves: leafyTop,
    paleRock: () => cracked({base: "#a2a8ad", light: "#c6ccd0", dark: "#828a91"}, "#646c74", 32, 33),
    darkRock: () => cracked({base: "#4b3c52", light: "#5f4e66", dark: "#3b2f43"}, "#2f2537", 32, 34),
    softRock: () => cracked({base: "#8a6650", light: "#a9826a", dark: "#6f4f40"}, "#4d352c", 16, 39),
    ash: () => dirt({base: "#5b3a3f", light: "#754a4c", dark: "#432a31"}, 61, 120, flecks(["#2f2027", "#8b5650"], 260)),
    ashGlowing: () => dirt({base: "#4b2e35", light: "#633d41", dark: "#372329"}, 62, 90, flecks(["#ff6a3a", "#c93a2c", "#2b1c22"], 190)),
    scrap: scrapTop,
    brick: () => brickTop({base: "#bb6244", light: "#db8560", dark: "#964935"}, "#7c3d30", 35),
    steel: () => plated({base: "#34737b", light: "#4f939a", dark: "#285b64"}, "#1f4a53", "#7cc4c4", 36),
};

const FACE_WIDTH_PX = 128;

interface FaceLook {
    readonly heightPx: number;
    readonly draw: (paper: Paper, heightPx: number, random: Random) => void;
}

function rockFace(tones: Tones, crack: HexColorText, columnPx: number, seed: number): FaceLook["draw"] {
    return (paper, heightPx) => void paper.each((x, y) => {
        const column = Math.floor((x + Math.sin(y / 5) * 2) / columnPx), along = (x + Math.sin(y / 5) * 2) - column * columnPx, columns = FACE_WIDTH_PX / columnPx, tone = hashed((column + columns) % columns, 0, seed);
        const foot = y / heightPx, face = mixedRgb(rgbOf(tones.base), rgbOf(tone < 0.5 ? tones.dark : tones.light), Math.abs(tone - 0.5) * 1.1);
        if (along < 1.5) return rgbOf(crack);
        if (along < 3.5) return mixedRgb(face, rgbOf(tones.light), 0.6);
        const isLedge = hashed((column + columns) % columns, Math.floor(y / 7), seed + 1) > 0.72 && y % 7 === 0;
        return isLedge ? rgbOf(crack) : mixedRgb(face, rgbOf(crack), Math.floor(foot * 4) / 4 * 0.5);
    });
}

const FACES: Readonly<Record<string, FaceLook>> = {
    paleRockFace: {heightPx: 30, draw: rockFace({base: "#7d858d", light: "#a2aab0", dark: "#626a73"}, "#454c55", 16, 51)},
    darkRockFace: {heightPx: 26, draw: rockFace({base: "#3f3247", light: "#564660", dark: "#30263a"}, "#211a29", 16, 52)},
    softRockFace: {heightPx: 16, draw: rockFace({base: "#6f4f40", light: "#8a6650", dark: "#593d33"}, "#3b2722", 8, 58)},
    abyssFace: {heightPx: 88, draw: (paper, heightPx, random) => {
        rockFace({base: "#545c67", light: "#77818b", dark: "#414953"}, "#2b313a", 16, 53)(paper, heightPx, random);
        for (let y = 0; y < heightPx; y++) for (let x = 0; x < FACE_WIDTH_PX; x++) {
            const haze = (y / heightPx - 0.42) / 0.58 + (hashed(x >> 1, y >> 1, 54) - 0.5) * 0.16;
            if (haze > 0) paper.put(x, y, rgbOf("#56616b"), Math.round(Math.min(1, Math.floor(haze * 6) / 5) * 255));
        }
    }},
    girderFace: {heightPx: 14, draw: (paper, heightPx) => void paper.each((x, y) => {
        const along = x % 32, isBrace = Math.abs((along < 16 ? along : 32 - along) - (y - 3) * 1.6) < 2;
        return rgbOf(y < 2 ? "#c2d4d1" : y < 4 || y > heightPx - 3 ? "#2c4b53" : isBrace ? "#6f9599" : "#456a70");
    })},
    bankFace: {heightPx: 7, draw: (paper, heightPx) => void paper.each((x, y) => rgbOf(y === 0 ? "#8d8a72" : y > heightPx - 3 ? "#2f7594" : hashed(x >> 2, y >> 1, 55) > 0.5 ? "#77735f" : "#686553"))},
    leavesFace: {heightPx: 14, draw: (paper, heightPx) => void paper.each((x, y) => rgbOf(DEEP_LEAVES[hashed(x >> 1, y >> 1, 56) > 0.35 + y / heightPx * 0.5 ? 1 : 0]))},
    scrapFace: {heightPx: 12, draw: (paper, heightPx) => void paper.each((x, y) => rgbOf(hashed(x >> 2, y >> 1, 57) > 0.6 ? "#7c5140" : y > heightPx / 2 ? "#3c2c2e" : "#54403b"))},
    brickFace: {heightPx: 44, draw: (paper, heightPx, random) => {
        paper.rect(0, 0, FACE_WIDTH_PX, heightPx, rgbOf("#5c2f2a"));
        for (let row = 0; row * 6 < heightPx; row++) for (let column = 0; column < FACE_WIDTH_PX / 16; column++) {
            const face = mixedRgb(rgbOf("#9a4f3a"), rgbOf(random.next() < 0.5 ? "#7b3d31" : "#b66548"), random.next() * 0.7), left = column * 16 + row % 2 * 8;
            paper.rect(left, row * 6, 15, 5, face).rect(left, row * 6, 15, 1, mixedRgb(face, rgbOf("#d08462"), 0.5));
        }
        paper.rect(0, 0, FACE_WIDTH_PX, 5, rgbOf("#d9b88c")).rect(0, 4, FACE_WIDTH_PX, 2, rgbOf("#7d6348")).rect(0, heightPx - 7, FACE_WIDTH_PX, 7, rgbOf("#6d6a68")).rect(0, heightPx - 7, FACE_WIDTH_PX, 1, rgbOf("#96928d"));
        for (let pillar = 0; pillar < FACE_WIDTH_PX; pillar += 64) paper.rect(pillar, 5, 8, heightPx - 5, rgbOf("#7b4034")).rect(pillar + 1, 5, 2, heightPx - 5, rgbOf("#a85d45"));
        for (let window = 24; window < FACE_WIDTH_PX; window += 64) {
            paper.rect(window, 12, 26, 20, rgbOf("#33282e")).rect(window + 2, 14, 22, 16, rgbOf("#7fb7bd")).rect(window + 2, 14, 22, 4, rgbOf("#bfe3de"));
            for (const bar of [7, 15]) paper.rect(window + bar, 14, 2, 16, rgbOf("#33282e"));
            paper.rect(window + 2, 21, 22, 2, rgbOf("#33282e"));
        }
    }},
    steelFace: {heightPx: 44, draw: (paper, heightPx) => {
        paper.rect(0, 0, FACE_WIDTH_PX, heightPx, rgbOf("#285b64")).rect(0, 0, FACE_WIDTH_PX, 4, rgbOf("#7cc4c4")).rect(0, 4, FACE_WIDTH_PX, 3, rgbOf("#1b424b")).rect(0, heightPx - 8, FACE_WIDTH_PX, 8, rgbOf("#1b424b"));
        for (let panel = 0; panel < FACE_WIDTH_PX; panel += 32) {
            paper.rect(panel + 2, 10, 28, heightPx - 22, rgbOf("#34737b")).rect(panel + 2, 10, 28, 1, rgbOf("#5aa0a4")).rect(panel + 2, heightPx - 13, 28, 1, rgbOf("#1b424b")).rect(panel, 7, 1, heightPx - 15, rgbOf("#1b424b"));
            for (const x of [panel + 4, panel + 26]) for (const y of [13, heightPx - 17]) paper.rect(x, y, 2, 2, rgbOf("#8fd0cd"));
            paper.rect(panel + 11, 20, 10, 2, rgbOf("#1b424b")).rect(panel + 11, 25, 10, 2, rgbOf("#1b424b"));
        }
    }},
};

export function facePictures(): ReadonlyMap<string, Paper> {
    return new Map(Object.entries(FACES).map(([name, {heightPx, draw}]) => {
        const paper = new Paper(FACE_WIDTH_PX, heightPx, PaperEdge.Wraps);
        draw(paper, heightPx, new Random(FACE_WIDTH_PX));
        return [name, paper];
    }));
}

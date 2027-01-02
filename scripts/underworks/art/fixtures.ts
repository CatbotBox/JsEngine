import type {Picture} from "../../shopkeeper/art/canvas";
import {boiler, crank, gate} from "./machines";
import {BRASSY, COPPER, CREAM, GLASS, IRON, Metalwork, RED, SLATE, STONE, TEAL, VERDIGRIS, WindowLight, WOOD, YELLOW} from "./metalwork";
import type {Tones} from "./metalwork";
import {TILE_PX} from "./palette";
import {rgbOf} from "./paper";

export interface Fixture {
    readonly picture: Picture;
    readonly columns: number;
    readonly rows: number;
    readonly belowPx: number;
    readonly isOverhead?: boolean;
    readonly shiftPx?: number;
}

export interface PicturePlace {
    readonly leftPx: number;
    readonly topPx: number;
}

const PipeWay = {Right: "Right", Left: "Left", Up: "Up", Down: "Down"} as const;

type PipeWay = typeof PipeWay[keyof typeof PipeWay];

const GateBeam = {Striped: "Striped", Plain: "Plain"} as const;

type GateBeam = typeof GateBeam[keyof typeof GateBeam];

const BELOW_PX = 8;
const NO_TILES = 0;

const ICONS = {
    hammer: ["..xxxxxx..", ".xxxxxxxx.", ".xxxxxxxx.", "....oo....", "....oo....", "....oo....", "....oo....", "....oo....", "....oo....", ".........."],
    pot: ["...oooo...", "..........", "oxxxxxxxxo", "oxxxxxxxxo", ".xxxxxxxx.", ".xxxxxxxx.", ".xxxxxxxx.", "..xxxxxx..", "..........", ".........."],
    cog: ["....xx....", ".xx.xx.xx.", ".xxxxxxxx.", "..xxooxx..", "xxxo..oxxx", "xxxo..oxxx", "..xxooxx..", ".xxxxxxxx.", ".xx.xx.xx.", "....xx...."],
    leaf: [".......xx.", ".....xxxx.", "...xxxxox.", "..xxxxoxx.", ".xxxxoxxx.", ".xxxoxxx..", ".xxoxxx...", "..oxxx....", ".o........", "o........."],
    saw: ["..........", "oo........", "ooxxxxxxxx", "ooxxxxxxxx", "ooxxxxxxx.", "ooxxxxx...", ".x.x.x....", "..........", "..........", ".........."],
    crate: ["xxxxxxxxxx", "xoxxxxxxox", "xxoxxxxoxx", "xxxoxxoxxx", "xxxxooxxxx", "xxxxooxxxx", "xxxoxxoxxx", "xxoxxxxoxx", "xoxxxxxxox", "xxxxxxxxxx"],
    wood: ["....xx....", "...xxxx...", "..xxxxxx..", "...xxxx...", "..xxxxxx..", ".xxxxxxxx.", "xxxxxxxxxx", "....oo....", "....oo....", "....oo...."],
    wind: ["....x.....", "....xx....", "....xxx...", "xxx.oo....", ".xxxoo....", "..xx.oxx..", ".....oxxx.", "...xxo.xx.", "...xx.....", "....x....."],
    down: ["xx........", "xx........", "xxxx......", "..xx......", "..xxxx....", "....xx....", "....xxxx..", "......xx..", "......xxxx", "........xx"],
    wheat: ["....xx....", "..x.xx.x..", "..xxxxxx..", "..x.xx.x..", "..xxxxxx..", "..x.xx.x..", "...xxxx...", "....oo....", "....oo....", "....oo...."],
    fire: [".....x....", "....xx....", "...xxx.x..", "..xxxxxx..", ".xxxoxxx..", ".xxoooxxx.", ".xxoooxxx.", "..xoooxx..", "...xxxx...", ".........."],
} as const;

function work(columns: number, heightPx: number): Metalwork {
    return new Metalwork(columns * TILE_PX, heightPx);
}

function signPlate(art: Metalwork, x: number, y: number, icon: keyof typeof ICONS, colors: {readonly plate: Tones, readonly x: `#${string}`, readonly o: `#${string}`}, scale = 2): void {
    const side = 10 * scale + 8;
    art.box(x - side / 2, y - side / 2, side, side, colors.plate).pattern(ICONS[icon], x - 5 * scale, y - 5 * scale, {x: colors.x, o: colors.o}, scale);
}

function forge(): Fixture {
    const art = work(7, 196), glow = ["#ff7a2e", "#ffb045", "#ffe58a"] as const;
    art.shadowBox(4, 180, 220, 12).box(150, 2, 30, 62, IRON).box(146, 2, 38, 9, IRON).box(190, 20, 22, 44, IRON).box(187, 20, 28, 8, IRON);
    art.bricks(6, 110, 212, 76, ["#332a30", "#534750", "#6f616a", "#8f7f86"], 1).shingles(4, 44, 216, 72, SLATE, 2).moss(3, 14, 52, 90, 30, 4).moss(4, 120, 96, 90, 8, 3, 5);
    art.ellipse(70, 152, 40, 34, rgbOf("#2a2529")).rect(30, 152, 80, 34, rgbOf("#2a2529")).ellipse(70, 154, 34, 28, rgbOf("#5b231c")).rect(36, 154, 68, 32, rgbOf("#5b231c"));
    glow.forEach((color, ring) => art.ellipse(70, 168 + ring * 3, 28 - ring * 8, 20 - ring * 5, rgbOf(color)));
    art.rect(36, 182, 68, 4, rgbOf("#ff9a3c"));
    art.box(126, 166, 34, 9, IRON).box(136, 174, 14, 12, IRON).box(118, 166, 10, 5, IRON).window(172, 130, 32, 24, WindowLight.On);
    signPlate(art, 136, 134, "hammer", {plate: BRASSY, x: "#3b3238", o: "#7d543a"});
    return {picture: art, columns: 7, rows: 4, belowPx: BELOW_PX};
}

function kitchen(): Fixture {
    const art = work(7, 214);
    art.shadow(114, 196, 104, 15).bar(182, 138, 214, 66, 20, COPPER).box(202, 54, 20, 14, BRASSY);
    art.ball(104, 128, 92, 74, COPPER).band(14, 112, 180, 9, BRASSY).ball(104, 58, 44, 15, BRASSY).ball(104, 40, 9, 9, BRASSY).moss(5, 30, 66, 60, 14, 3);
    art.rect(18, 186, 172, 16, rgbOf("#4b2a22")).box(20, 186, 168, 15, STONE);
    art.ellipse(66, 158, 19, 19, rgbOf("#4b2a22")).ellipse(66, 158, 16, 16, rgbOf("#ffd070")).ellipse(62, 153, 8, 7, rgbOf("#fff0b4")).rect(65, 142, 3, 32, rgbOf("#4b2a22")).rect(50, 157, 32, 3, rgbOf("#4b2a22"));
    art.door(98, 150, 30, 50, WOOD);
    for (let stripe = 0; stripe < 7; stripe++) art.rect(90 + stripe * 7, 136, 7, 13, rgbOf(stripe % 2 === 0 ? "#fff6dc" : "#d9604a")).rect(90 + stripe * 7, 147, 7, 2, rgbOf("#5a2420"));
    signPlate(art, 156, 158, "pot", {plate: CREAM, x: "#cb7a45", o: "#4b2a22"});
    return {picture: art, columns: 7, rows: 4, belowPx: BELOW_PX + 4};
}

function mechanic(): Fixture {
    const art = work(8, 212);
    art.shadowBox(4, 198, 252, 10).planks(6, 124, 244, 80, TEAL, 3, 12).shingles(4, 62, 248, 68, TEAL, 5).cog(176, 54, 50, 12, 0.1, 1, BRASSY, 0.34).cog(176, 54, 18, 8, 0, 1, IRON, 0.35).moss(6, 12, 70, 80, 20, 4);
    art.rect(22, 138, 112, 66, rgbOf("#1b2a30")).rect(26, 142, 104, 62, rgbOf("#2c3f45")).rect(26, 190, 104, 14, rgbOf("#45585c"));
    for (let stripe = 0; stripe < 14; stripe++) art.rect(22 + stripe * 8, 132, 8, 8, rgbOf(stripe % 2 === 0 ? "#f2c13c" : "#332c30"));
    art.cog(62, 176, 20, 9, 0.3, 1, COPPER, 0.3).box(90, 172, 32, 26, RED).box(96, 164, 20, 10, IRON).bar(32, 150, 48, 164, 4, IRON).bar(114, 146, 104, 158, 3, BRASSY);
    art.window(154, 146, 30, 24, WindowLight.On).door(204, 152, 26, 52, YELLOW);
    signPlate(art, 218, 134, "cog", {plate: IRON, x: "#ffdd8c", o: "#b07a2e"}, 1);
    return {picture: art, columns: 8, rows: 4, belowPx: BELOW_PX};
}

function healer(): Fixture {
    const art = work(7, 208);
    art.shadowBox(6, 192, 214, 12);
    art.ball(112, 100, 84, 78, GLASS).rect(20, 104, 188, 80, rgbOf("#3c6b70"));
    for (let rib = -3; rib <= 3; rib++) for (let y = 24; y < 104; y++) {
        const wide = Math.sqrt(Math.max(0, 1 - ((y - 100) / 78) ** 2)) * 84;
        art.rect(112 + rib * wide / 3.5, y, 2, 1, rgbOf("#f4fffa"));
    }
    for (const y of [48, 76]) {
        const half = Math.sqrt(1 - ((y - 100) / 78) ** 2) * 84;
        art.rect(112 - half, y, half * 2, 2, rgbOf("#f4fffa"));
    }
    art.moss(8, 46, 84, 130, 14, 9, 9).ball(112, 22, 7, 7, BRASSY);
    art.box(18, 106, 188, 90, CREAM).rect(18, 104, 188, 6, rgbOf("#4f9a6a")).rect(18, 104, 188, 2, rgbOf("#8fd0a0")).window(34, 130, 34, 28, WindowLight.Off).window(156, 130, 34, 28, WindowLight.Off).door(98, 140, 30, 55, VERDIGRIS);
    for (const x of [34, 156]) art.box(x - 2, 164, 38, 10, WOOD).moss(x, x + 3, 162, 28, 4, 4, 5);
    signPlate(art, 113, 122, "leaf", {plate: VERDIGRIS, x: "#f4fffa", o: "#1f4a45"}, 1);
    return {picture: art, columns: 7, rows: 4, belowPx: BELOW_PX + 2};
}

function carpenter(): Fixture {
    const art = work(7, 190);
    art.shadowBox(4, 176, 218, 10).planks(6, 106, 150, 76, WOOD, 7).shingles(2, 34, 220, 78, ["#4a3323", "#96683c", "#c4935a", "#e9c187"], 8).moss(9, 130, 40, 70, 24, 4);
    for (const x of [160, 212]) art.box(x, 110, 8, 72, WOOD);
    for (let row = 0; row < 3; row++) for (let end = 0; end < 4 - row; end++) art.ball(174 + end * 11 + row * 5, 174 - row * 10, 5, 5, ["#4a3323", "#a87946", "#e9c187", "#fff0cc"]);
    art.door(66, 130, 30, 52, VERDIGRIS).window(22, 132, 30, 24, WindowLight.On).cog(128, 150, 17, 14, 0, 1, STONE, 0.18);
    signPlate(art, 128, 122, "saw", {plate: CREAM, x: "#8b8580", o: "#7d543a"}, 1);
    return {picture: art, columns: 7, rows: 4, belowPx: BELOW_PX};
}

function store(): Fixture {
    const art = work(8, 180);
    art.shadowBox(4, 166, 250, 10).box(6, 92, 244, 80, RED).shingles(6, 34, 244, 56, RED, 10).moss(10, 20, 40, 90, 16, 3);
    for (let rib = 0; rib < 12; rib++) art.rect(14 + rib * 20, 96, 2, 70, rgbOf("#a83e30"));
    art.rect(20, 118, 150, 50, rgbOf("#33282e")).rect(24, 122, 142, 46, rgbOf("#6b4a3a"));
    for (let item = 0; item < 8; item++) art.ball(36 + item * 17, 140 - item % 3 * 3, 6, 6 + item % 2 * 3, [BRASSY, VERDIGRIS, CREAM, COPPER][item % 4]);
    art.planks(20, 148, 150, 22, WOOD, 4, 12);
    for (let stripe = 0; stripe < 20; stripe++) art.rect(14 + stripe * 8, 98, 8, 20, rgbOf(stripe % 2 === 0 ? "#fff6dc" : "#3f9a9a")).rect(14 + stripe * 8, 116, 8, 3, rgbOf(stripe % 2 === 0 ? "#c9b797" : "#2f6a73"));
    art.door(194, 120, 30, 50, WOOD);
    signPlate(art, 209, 76, "crate", {plate: YELLOW, x: "#c4935a", o: "#5f431a"});
    return {picture: art, columns: 8, rows: 4, belowPx: BELOW_PX};
}

function hut(tones: Tones, roof: Tones, seed: number): Fixture {
    const art = work(4, 150);
    art.shadow(68, 136, 58, 12).tank(14, 66, 100, 66, tones).band(14, 84, 100, 5, IRON).ball(64, 54, 54, 24, roof).ball(64, 34, 8, 6, BRASSY).box(88, 14, 13, 32, IRON).box(85, 12, 19, 6, IRON).moss(seed, 24, 40, 50, 16, 3);
    art.door(50, 98, 26, 42, WOOD).window(20, 100, 20, 18, WindowLight.On).window(88, 100, 18, 18, seed % 2 === 0 ? WindowLight.On : WindowLight.Off);
    return {picture: art, columns: 4, rows: 3, belowPx: BELOW_PX + 2};
}

function jobBoard(): Fixture {
    const art = work(6, 116), papers: readonly (readonly [number, number, number, number, `#${string}`])[] = [[24, 44, 20, 24, "#fff6dc"], [48, 40, 24, 18, "#ffe68a"], [50, 62, 20, 16, "#f4fffa"], [78, 42, 18, 26, "#fff6dc"], [100, 40, 22, 20, "#bfe6c8"], [102, 64, 18, 14, "#f8c0a8"], [128, 44, 22, 26, "#fff6dc"], [26, 72, 16, 10, "#bfe6f0"], [80, 72, 16, 9, "#ffe68a"], [152, 42, 16, 18, "#f8c0a8"], [130, 74, 20, 8, "#fff6dc"]];
    art.shadow(98, 106, 84, 8).box(14, 30, 10, 78, WOOD).box(168, 30, 10, 78, WOOD).planks(10, 34, 172, 54, WOOD, 11, 14).shingles(2, 8, 188, 24, TEAL, 12).cog(96, 12, 12, 8, 0, 1, BRASSY, 0.34);
    for (const [x, y, width, height, color] of papers) {
        art.rect(x + 1, y + 1, width, height, rgbOf("#3f2a22")).rect(x, y, width, height, rgbOf(color)).rect(x + (width >> 1), y, 2, 2, rgbOf("#d9604a"));
        for (let line = 5; line < height - 2; line += 3) art.rect(x + 3, y + line, width - 6 - line % 4, 1, rgbOf("#8b8580"));
    }
    return {picture: art, columns: 6, rows: 1, belowPx: BELOW_PX};
}

function stall(cloth: Tones, seed: number): Fixture {
    const art = work(4, 96), goods: readonly Tones[] = [YELLOW, RED, VERDIGRIS, CREAM, COPPER];
    art.shadowBox(4, 82, 122, 10).box(8, 36, 5, 52, WOOD).box(115, 36, 5, 52, WOOD).planks(6, 62, 116, 26, WOOD, seed, 10).rect(6, 56, 116, 8, rgbOf("#3f2a22")).rect(7, 57, 114, 6, rgbOf("#d2a273"));
    for (let item = 0; item < 9; item++) art.ball(18 + item * 11.5, 54, 5, 4 + (item + seed) % 3, goods[(item + seed) % goods.length]);
    for (let stripe = 0; stripe < 10; stripe++) {
        const left = 2 + stripe * 12.4, isPlain = stripe % 2 === 0;
        art.rect(left, 12, 13, 24, rgbOf(isPlain ? "#fff6dc" : cloth[2])).rect(left, 12, 13, 3, rgbOf(isPlain ? "#ffffff" : cloth[3])).ellipse(left + 6.5, 36, 6.5, 5, rgbOf(isPlain ? "#e2d3b2" : cloth[1]));
    }
    art.rect(0, 10, 128, 2, rgbOf(cloth[0]));
    return {picture: art, columns: 4, rows: 2, belowPx: BELOW_PX};
}

function well(): Fixture {
    const art = work(5, 176);
    art.shadow(84, 150, 76, 18).ellipse(80, 138, 76, 26, rgbOf("#4c4747")).ellipse(80, 134, 74, 24, rgbOf("#d8d1c5")).ellipse(80, 135, 66, 19, rgbOf("#8b8580")).ellipse(80, 137, 64, 17, rgbOf("#469fbd")).ellipse(70, 133, 34, 7, rgbOf("#78cbd9"));
    art.tank(58, 66, 44, 62, COPPER).band(58, 84, 44, 6, BRASSY).band(58, 112, 44, 6, BRASSY).ball(80, 50, 34, 24, COPPER).ball(80, 24, 7, 7, BRASSY).bar(108, 56, 128, 60, 9, COPPER).bar(52, 56, 32, 60, 9, COPPER).rect(126, 64, 4, 66, rgbOf("#b4e9ec"), 220).rect(30, 64, 4, 66, rgbOf("#b4e9ec"), 220).ellipse(128, 134, 9, 4, rgbOf("#e8fbfa")).ellipse(32, 134, 9, 4, rgbOf("#e8fbfa")).moss(14, 58, 34, 40, 8, 2, 5);
    return {picture: art, columns: 5, rows: 2, belowPx: 24};
}

function chimney(heightPx: number, tones: Tones, seed: number): Fixture {
    const art = work(4, heightPx), base = heightPx - 46;
    art.shadow(70, heightPx - 14, 56, 12).box(12, base, 104, 38, STONE).box(20, base - 10, 88, 14, STONE);
    for (let y = 14; y < base - 4; y++) {
        const half = 22 + (y / base) * 16;
        for (let x = -Math.ceil(half); x <= half; x++) {
            const across = (x + half) / (2 * half), row = Math.floor(y / 7), isJoint = y % 7 === 0 || (x + 60 + row % 2 * 6) % 12 === 0, [outline, dark, main, light] = tones;
            art.put(64 + x, y, rgbOf(x <= -half + 1 || x >= half - 1 ? outline : isJoint ? dark : across < 0.32 && across > 0.12 ? light : across < 0.7 ? main : dark));
        }
    }
    for (const share of [0.3, 0.62]) {
        const y = Math.round(base * share), half = 24 + share * 16;
        art.band(64 - half, y, half * 2, 7, IRON);
    }
    art.ellipse(64, 14, 27, 9, rgbOf("#2a2529")).ellipse(64, 13, 25, 7, rgbOf(tones[3])).ellipse(64, 14, 19, 5, rgbOf("#2a2529")).moss(seed, 24, base - 10, 76, 14, 5, 8);
    return {picture: art, columns: 4, rows: 2, belowPx: BELOW_PX};
}

function cooler(): Fixture {
    const art = work(7, 250);
    art.shadow(118, 232, 104, 16);
    for (let y = 16; y < 228; y++) {
        const share = y / 228, half = 62 + 40 * (share - 0.35) ** 2 * 2.3 + share * 12;
        for (let x = -Math.ceil(half); x <= half; x++) {
            const across = (x + half) / (2 * half), panel = (across * 14) % 1;
            art.put(112 + x, y + Math.round(Math.sqrt(1 - (across * 2 - 1) ** 2) * 9), rgbOf(x <= -half + 1 || x >= half - 1 ? "#6d5f52" : panel < 0.1 || y % 26 === 0 ? "#b5a486" : across < 0.28 && across > 0.08 ? "#fff6dc" : across < 0.68 ? "#eadcbc" : "#c9b797"));
        }
    }
    art.ellipse(112, 20, 68, 15, rgbOf("#6d5f52")).ellipse(112, 19, 66, 13, rgbOf("#fff6dc")).ellipse(112, 21, 57, 10, rgbOf("#57514f"));
    for (let stripe = 0; stripe < 2; stripe++) art.band(42 - stripe * 1, 46 + stripe * 18, 140 + stripe * 2, 8, RED);
    art.door(100, 196, 28, 38, TEAL).moss(15, 20, 206, 70, 22, 7, 11).moss(16, 150, 190, 60, 34, 7, 10);
    return {picture: art, columns: 7, rows: 4, belowPx: 16};
}

function buriedCog(): Fixture {
    const art = work(12, 250);
    art.shadow(200, 196, 180, 38).cog(192, 176, 172, 16, 0.1, 0.92, COPPER, 0.42).cog(192, 166, 172, 16, 0.1, 0.92, COPPER, 0.42);
    for (let spoke = 0; spoke < 5; spoke++) {
        const angle = Math.PI + 0.35 + spoke * 0.62;
        art.bar(192, 166, 192 + Math.cos(angle) * 84, 166 + Math.sin(angle) * 76, 24, COPPER);
    }
    art.cog(192, 166, 50, 10, 0, 0.92, BRASSY, 0.34);
    for (let y = 196; y < 250; y++) for (let x = 0; x < 384; x++) {
        const mound = 200 + Math.sin(x / 31) * 5 + ((x - 192) / 192) ** 2 * 26;
        if (y > mound) art.clear(x, y);
    }
    art.moss(17, 20, 200, 344, 12, 34, 14).moss(18, 60, 40, 250, 50, 8, 11);
    return {picture: art, columns: 12, rows: 3, belowPx: 18};
}

function pipeTones(): Tones {
    return ["#4b2a22", "#9a5433", "#cf7f4a", "#f2ae72"];
}

function pipeAcross(art: Metalwork, left: number, top: number, width: number, height: number): void {
    const [outline, dark, base, light] = pipeTones();
    for (let y = 0; y < height; y++) {
        const down = y / height;
        art.rect(left, top + y, width, 1, rgbOf(y < 2 || y > height - 3 ? outline : down < 0.1 ? base : down < 0.3 ? light : down < 0.62 ? base : dark));
        if (down > 0.3 && down < 0.9 && y % 5 === 0) for (let streak = 0; streak < width; streak += 23) art.rect(left + (streak + y * 3) % width, top + y, 6, 1, rgbOf(dark));
    }
}

function pipeDown(art: Metalwork, left: number, top: number, width: number, height: number): void {
    const [outline, dark, base, light] = pipeTones();
    for (let x = 0; x < width; x++) {
        const across = x / width;
        art.rect(left + x, top, 1, height, rgbOf(x < 2 || x > width - 3 ? outline : across < 0.12 ? base : across < 0.36 ? light : across < 0.68 ? base : dark));
        if (x % 11 === 5 && across > 0.36) for (let streak = 0; streak < height; streak += 29) art.rect(left + x, top + (streak + x * 7) % height, 2, 9, rgbOf(dark));
    }
}

function flangeAcross(art: Metalwork, left: number, top: number, width: number): void {
    art.box(left, top, width, 13, VERDIGRIS);
    for (let x = 6; x < width - 4; x += 12) art.rect(left + x, top + 5, 4, 4, rgbOf("#1f4a45")).rect(left + x, top + 5, 3, 2, rgbOf("#a1d6bd"));
}

function flangeDown(art: Metalwork, left: number, top: number, height: number): void {
    art.box(left, top, 13, height, VERDIGRIS);
    for (let y = 6; y < height - 4; y += 12) art.rect(left + 5, top + y, 4, 4, rgbOf("#1f4a45")).rect(left + 5, top + y, 3, 2, rgbOf("#a1d6bd"));
}

const PIPE_PX = 100;
const PIPE_TOP_PX = 4;

function pipeLong(seed: number): Fixture {
    const art = work(4, 112);
    pipeAcross(art, 0, PIPE_TOP_PX, 128, PIPE_PX);
    flangeDown(art, 0, 0, PIPE_PX + 7);
    art.shadowBox(0, 105, 128, 7).moss(seed, 24, 8, 90, 16, 4 + seed % 3, 10).moss(seed + 40, 10, 96, 110, 8, 4, 7);
    return {picture: art, columns: 4, rows: 3, belowPx: BELOW_PX};
}

function pipeTall(seed: number): Fixture {
    const art = work(3, 128);
    pipeDown(art, 0, 0, 96, 128);
    flangeAcross(art, 0, 0, 96);
    art.moss(seed, 8, 20, 60, 90, 3 + seed % 3, 10);
    return {picture: art, columns: 3, rows: 4, belowPx: NO_TILES};
}

function pipeMouth(opens: PipeWay, seed: number): Fixture {
    const opensRight = opens === PipeWay.Right, art = work(3, 112), rimX = opensRight ? 74 : 22;
    pipeAcross(art, opensRight ? 0 : 20, PIPE_TOP_PX, 76, PIPE_PX);
    flangeDown(art, opensRight ? 60 : 24, 0, PIPE_PX + 7);
    art.shadowBox(opensRight ? 0 : 10, 105, 84, 7).ellipse(rimX, 54, 18, 52, rgbOf("#4b2a22")).ellipse(rimX, 54, 16, 50, rgbOf("#f2ae72")).ellipse(rimX + (opensRight ? 1 : -1), 54, 12, 44, rgbOf("#2a1d22")).ellipse(rimX + (opensRight ? 4 : -4), 62, 7, 30, rgbOf("#45303a")).moss(seed, rimX - 12, 92, 26, 10, 3, 9).moss(seed + 1, 20, 6, 50, 10, 3, 9);
    return {picture: art, columns: 3, rows: 3, belowPx: BELOW_PX};
}

function pipeElbow(across: PipeWay, along: PipeWay, seed: number): Fixture {
    const goesRight = across === PipeWay.Right, goesDown = along === PipeWay.Down, art = work(3, 112), [outline, dark, base, light] = pipeTones(), centreX = goesRight ? 96 : 0, centreY = goesDown ? 108 : 0, outer = 104;
    for (let y = 0; y < 108; y++) for (let x = 0; x < 96; x++) {
        const right = (x + 0.5 - centreX) / 96, down = (y + 0.5 - centreY) / outer, distance = Math.hypot(right, down), lit = -(right * 0.5 + down * 0.85) / Math.max(0.01, distance), across = 1 - distance;
        if (distance > 1 || distance < 0.02) continue;
        const shade = lit > 0 ? across : 1 - across;
        art.put(x, y, rgbOf(distance > 0.975 ? outline : shade < 0.12 ? base : shade < 0.36 ? light : shade < 0.7 ? base : dark));
    }
    art.moss(seed, 20, 14, 56, 70, 4, 10);
    if (!goesDown) art.shadowBox(0, 105, 96, 6);
    return {picture: art, columns: 3, rows: 3, belowPx: BELOW_PX};
}

function pipeArch(seed: number): Fixture {
    const art = work(8, 128);
    pipeAcross(art, 0, 4, 256, 84);
    for (const x of [0, 82, 164, 243]) flangeDown(art, x, 0, 91);
    art.moss(seed, 20, 8, 220, 18, 9, 11);
    for (const x of [30, 90, 150, 205]) for (let strand = 0; strand < 4; strand++) for (let y = 0; y < 18 + (x + strand * 7) % 17; y++) art.rect(x + strand * 5 + Math.round(Math.sin(y / 4 + strand)), 86 + y, 2, 1, rgbOf(y % 5 < 2 ? "#71b350" : "#33733f"));
    return {picture: art, columns: 8, rows: NO_TILES, belowPx: NO_TILES, isOverhead: true};
}

function pipeLeg(): Fixture {
    const art = work(2, 88);
    art.shadow(34, 78, 28, 7).box(12, 0, 40, 76, IRON).box(6, 66, 52, 16, STONE).bar(16, 12, 48, 58, 5, IRON).bar(48, 12, 16, 58, 5, IRON);
    return {picture: art, columns: 2, rows: 2, belowPx: BELOW_PX};
}

function gantry(): Fixture {
    const art = work(8, 64);
    art.box(0, 0, 256, 12, YELLOW).box(0, 44, 256, 14, YELLOW).rect(0, 12, 256, 32, rgbOf("#6b6268"), 120);
    for (let brace = 0; brace < 8; brace++) art.bar(brace * 32 + 2, 42, brace * 32 + 16, 14, 4, YELLOW).bar(brace * 32 + 16, 14, brace * 32 + 30, 42, 4, YELLOW);
    for (let plank = 0; plank < 32; plank++) art.rect(plank * 8, 47, 4, 8, rgbOf(plank % 4 < 2 ? "#332c30" : "#f2c13c"));
    return {picture: art, columns: 8, rows: NO_TILES, belowPx: NO_TILES, isOverhead: true};
}

function gantryLeg(): Fixture {
    const art = work(2, 150);
    art.shadow(34, 138, 28, 8).box(10, 0, 10, 134, YELLOW).box(44, 0, 10, 134, YELLOW);
    for (let brace = 0; brace < 4; brace++) art.bar(18, 8 + brace * 32, 46, 36 + brace * 32, 4, YELLOW).bar(46, 8 + brace * 32, 18, 36 + brace * 32, 4, YELLOW);
    art.box(4, 126, 56, 16, STONE);
    return {picture: art, columns: 2, rows: 2, belowPx: BELOW_PX};
}

function turbineTower(): Fixture {
    const art = work(4, 260);
    art.shadow(70, 244, 52, 12).ellipse(64, 236, 50, 15, rgbOf("#6d5f52")).ellipse(64, 233, 48, 13, rgbOf("#d8d1c5"));
    for (let y = 30; y < 236; y++) {
        const half = 9 + (y - 30) / 206 * 15;
        for (let x = -Math.ceil(half); x <= half; x++) {
            const across = (x + half) / (2 * half), isStripe = y > 64 && y < 78 || y > 96 && y < 110;
            art.put(64 + x, y, rgbOf(Math.abs(x) > half - 1.2 ? "#5b5658" : isStripe ? across < 0.4 ? "#f59378" : "#d9604a" : across < 0.36 ? "#ffffff" : across < 0.7 ? "#eee9dd" : "#c5beb0"));
        }
    }
    art.ball(64, 30, 20, 14, TEAL).door(54, 204, 20, 32, TEAL).moss(19, 24, 232, 80, 8, 5, 8);
    return {picture: art, columns: 4, rows: 2, belowPx: 16};
}

function crane(): Fixture {
    const art = work(10, 268);
    art.shadow(90, 250, 74, 14).box(30, 212, 108, 42, STONE).box(66, 60, 14, 156, YELLOW).box(98, 60, 14, 156, YELLOW);
    for (let brace = 0; brace < 5; brace++) art.bar(78, 70 + brace * 29, 100, 96 + brace * 29, 4, YELLOW).bar(100, 70 + brace * 29, 78, 96 + brace * 29, 4, YELLOW);
    art.box(54, 44, 70, 42, RED).window(92, 54, 24, 22, WindowLight.Off).box(4, 30, 312, 12, YELLOW).box(4, 50, 312, 8, YELLOW).box(4, 36, 40, 40, IRON);
    for (let brace = 0; brace < 11; brace++) art.bar(46 + brace * 24, 50, 58 + brace * 24, 40, 3, YELLOW).bar(58 + brace * 24, 40, 70 + brace * 24, 50, 3, YELLOW);
    art.rect(278, 58, 2, 70, rgbOf("#2a2529")).rect(288, 58, 2, 70, rgbOf("#2a2529")).box(272, 126, 24, 14, IRON).bar(284, 140, 284, 152, 5, BRASSY).bar(284, 152, 276, 158, 5, BRASSY).moss(20, 34, 208, 90, 12, 6, 9);
    return {picture: art, columns: 10, rows: 2, belowPx: BELOW_PX + 6};
}

function gateBeam(tones: Tones, icon: keyof typeof ICONS, colors: {readonly plate: Tones, readonly x: `#${string}`, readonly o: `#${string}`}, mossSeed: number, beam: GateBeam): Fixture {
    const art = work(12, 72);
    art.box(0, 14, 384, 40, tones).rect(6, 42, 372, 5, rgbOf(tones[1]));
    if (beam === GateBeam.Striped) for (let stripe = 0; stripe < 23; stripe++) for (let y = 0; y < 10; y++) art.rect(6 + stripe * 16 + Math.floor((10 - y) / 2), 42 + y, 8, 1, rgbOf("#332c30"));
    for (let bolt = 16; bolt < 376; bolt += 22) if (Math.abs(bolt - 192) > 40) art.rect(bolt, 24, 4, 4, rgbOf(tones[3])).rect(bolt, 27, 4, 2, rgbOf(tones[0]));
    for (const x of [72, 312]) art.ball(x, 62, 8, 8, YELLOW).ball(x, 62, 4, 4, CREAM);
    signPlate(art, 192, 32, icon, colors, 4);
    art.moss(mossSeed, 6, 10, 90, 10, 5, 10).moss(mossSeed + 1, 280, 10, 90, 10, 5, 10);
    return {picture: art, columns: 12, rows: NO_TILES, belowPx: NO_TILES, isOverhead: true};
}

function gatePost(tones: Tones): Fixture {
    const art = work(2, 114);
    art.box(8, 4, 48, 110, tones).box(16, 20, 32, 84, ["#1f1a20", tones[1], tones[1], tones[2]]).box(4, 96, 56, 18, STONE);
    return {picture: art, columns: 2, rows: NO_TILES, belowPx: NO_TILES, isOverhead: true, shiftPx: 36};
}

function cart(): Fixture {
    const art = work(4, 92);
    art.shadow(66, 78, 56, 9).bar(104, 60, 126, 72, 5, WOOD).planks(14, 34, 92, 30, WOOD, 15, 92).rect(14, 48, 92, 2, rgbOf("#3f2a22"));
    for (const [x, y, tones] of [[30, 28, YELLOW], [46, 24, RED], [62, 28, YELLOW], [78, 24, VERDIGRIS], [92, 29, RED], [38, 18, VERDIGRIS], [70, 16, YELLOW]] as const) art.ball(x, y, 9, 8, tones);
    for (const x of [34, 86]) art.ball(x, 66, 15, 15, WOOD).ball(x, 66, 11, 11, ["#3f2a22", "#5f4030", "#7d543a", "#7d543a"]).bar(x - 11, 66, x + 11, 66, 3, WOOD).bar(x, 55, x, 77, 3, WOOD).ball(x, 66, 3, 3, IRON);
    return {picture: art, columns: 4, rows: 1, belowPx: BELOW_PX};
}

function waterPump(): Fixture {
    const art = work(2, 104);
    art.shadow(34, 92, 28, 8).box(4, 74, 56, 20, STONE).ellipse(32, 80, 22, 6, rgbOf("#469fbd")).ellipse(28, 79, 11, 3, rgbOf("#b4e9ec")).tank(22, 24, 20, 48, COPPER).band(22, 34, 20, 4, BRASSY).ball(32, 18, 12, 9, COPPER).bar(42, 36, 54, 40, 6, COPPER).rect(52, 42, 3, 34, rgbOf("#b4e9ec"), 220).bar(20, 14, 6, 34, 4, IRON).ball(6, 36, 4, 4, RED);
    return {picture: art, columns: 2, rows: 1, belowPx: BELOW_PX};
}

function pillarFoot(): Fixture {
    const art = work(2, 72);
    art.shadow(34, 60, 30, 9).box(4, 2, 56, 62, STONE);
    return {picture: art, columns: 2, rows: 2, belowPx: BELOW_PX};
}

function tent(cloth: Tones, seed: number): Fixture {
    const art = work(4, 110);
    art.shadow(68, 96, 58, 10);
    for (let y = 0; y < 78; y++) {
        const half = 6 + y * 0.66;
        for (let x = -Math.ceil(half); x <= half; x++) {
            const fold = (x + 60 + Math.floor(y / 9)) % 17 === 0, isEdge = Math.abs(x) > half - 1.5;
            art.put(64 + x, 20 + y, rgbOf(isEdge ? cloth[0] : fold ? cloth[1] : x < -half * 0.25 ? cloth[3] : x < half * 0.4 ? cloth[2] : cloth[1]));
        }
    }
    for (let y = 0; y < 44; y++) art.rect(64 - y * 0.3, 54 + y, y * 0.6 + 1, 1, rgbOf("#2b2730"));
    art.bar(64, 8, 64, 24, 4, WOOD).rect(66, 8, 14, 8, rgbOf(cloth[3])).moss(seed, 8, 94, 30, 5, 2, 6);
    return {picture: art, columns: 4, rows: 2, belowPx: BELOW_PX + 2};
}

function campfire(): Fixture {
    const art = work(2, 64);
    art.ellipse(32, 46, 31, 16, rgbOf("#ffb045"), 50).shadow(33, 52, 22, 7).bar(14, 50, 46, 42, 6, WOOD).bar(50, 50, 18, 42, 6, WOOD).ball(32, 34, 11, 13, RED).ball(32, 37, 8, 10, ["#ff7a2e", "#ff7a2e", "#ffb045", "#ffd070"]).ball(32, 41, 4, 5, CREAM);
    for (const [x, y] of [[9, 50], [20, 56], [34, 58], [47, 55], [55, 49]]) art.ball(x, y, 5, 3.5, STONE);
    return {picture: art, columns: 2, rows: 1, belowPx: BELOW_PX};
}

function signpost(icon: keyof typeof ICONS, plate: Tones, x: `#${string}`, o: `#${string}`): Fixture {
    const art = work(2, 76);
    art.shadow(34, 68, 17, 5).box(28, 30, 8, 38, WOOD);
    signPlate(art, 32, 20, icon, {plate, x, o}, 3);
    return {picture: art, columns: 1, rows: 1, belowPx: BELOW_PX};
}

function furnace(): Fixture {
    const art = work(6, 220);
    art.shadow(98, 204, 90, 12).tank(18, 60, 156, 136, IRON).ball(96, 54, 78, 30, IRON).box(80, 2, 34, 30, IRON).band(18, 82, 156, 9, COPPER).band(18, 176, 156, 9, COPPER).ellipse(96, 152, 44, 34, rgbOf("#2a2529")).ellipse(96, 153, 39, 29, rgbOf("#a8331f")).ellipse(96, 158, 33, 22, rgbOf("#ff7a2e")).ellipse(96, 164, 24, 15, rgbOf("#ffb045")).ellipse(96, 168, 14, 9, rgbOf("#fff0b4"));
    for (let bar = 0; bar < 5; bar++) art.rect(66 + bar * 14, 124, 4, 58, rgbOf("#2a2529"));
    art.ball(44, 126, 12, 12, BRASSY).ball(44, 126, 8, 8, CREAM).rect(44, 119, 2, 8, rgbOf("#d9604a")).ball(150, 126, 12, 12, BRASSY).ball(150, 126, 8, 8, CREAM).rect(150, 125, 7, 2, rgbOf("#d9604a"));
    return {picture: art, columns: 6, rows: 3, belowPx: BELOW_PX + 2};
}

function piston(): Fixture {
    const art = work(4, 200);
    art.shadow(68, 184, 56, 11).box(8, 130, 112, 56, IRON).tank(28, 70, 72, 66, BRASSY).band(28, 90, 72, 7, COPPER).lid(28, 70, 72, BRASSY).box(54, 8, 20, 62, STONE).box(36, 2, 56, 16, RED);
    art.rect(18, 148, 92, 20, rgbOf("#332c30")).ball(34, 158, 7, 7, RED).ball(64, 158, 7, 7, YELLOW).ball(94, 158, 7, 7, VERDIGRIS);
    return {picture: art, columns: 4, rows: 2, belowPx: BELOW_PX + 4};
}

function tankHouse(tones: Tones, seed: number): Fixture {
    const art = work(4, 156);
    art.shadow(70, 142, 58, 12).tank(10, 30, 108, 106, tones).lid(10, 30, 108, tones).band(10, 50, 108, 7, IRON).band(10, 112, 108, 7, IRON).bar(106, 64, 122, 64, 10, BRASSY).bar(122, 62, 122, 140, 9, BRASSY).ball(50, 88, 15, 15, CREAM).ball(50, 88, 11, 11, tones).moss(seed, 14, 20, 60, 12, 3, 9).moss(seed + 1, 14, 134, 90, 8, 5, 8);
    return {picture: art, columns: 4, rows: 3, belowPx: BELOW_PX};
}

function brokenEngine(): Fixture {
    const art = work(6, 150);
    art.shadow(98, 134, 90, 13).box(8, 70, 150, 62, TEAL).box(28, 38, 70, 40, TEAL).cog(146, 84, 42, 11, 0.4, 1, COPPER, 0.35).cog(146, 84, 15, 7, 0, 1, IRON, 0.3).rect(38, 48, 50, 22, rgbOf("#1b2a30")).bar(44, 66, 58, 40, 5, COPPER).bar(70, 66, 78, 34, 5, BRASSY).ball(34, 104, 13, 13, CREAM).rect(33, 96, 2, 9, rgbOf("#d9604a")).rect(66, 92, 52, 5, rgbOf("#1b3a42")).rect(66, 102, 52, 5, rgbOf("#1b3a42")).moss(24, 14, 124, 130, 10, 8, 10).moss(25, 30, 34, 50, 6, 3, 7);
    return {picture: art, columns: 6, rows: 3, belowPx: BELOW_PX + 2};
}

function bench(): Fixture {
    const art = work(3, 44);
    art.shadowBox(6, 34, 86, 6).planks(4, 8, 88, 14, WOOD, 13, 88).planks(2, 22, 92, 8, WOOD, 14, 92).box(10, 30, 6, 9, IRON).box(80, 30, 6, 9, IRON);
    return {picture: art, columns: 3, rows: 1, belowPx: BELOW_PX};
}

function barrels(): Fixture {
    const art = work(3, 72);
    art.shadow(50, 62, 42, 7).tank(8, 24, 30, 34, WOOD).lid(8, 24, 30, WOOD).band(8, 32, 30, 3, IRON).band(8, 50, 30, 3, IRON).tank(56, 20, 32, 38, TEAL).lid(56, 20, 32, TEAL).band(56, 34, 32, 4, YELLOW).tank(32, 32, 30, 30, COPPER).lid(32, 32, 30, COPPER).band(32, 44, 30, 3, IRON);
    return {picture: art, columns: 3, rows: 1, belowPx: BELOW_PX};
}

function crates(): Fixture {
    const art = work(3, 84), crate = (left: number, top: number, side: number): void => {
        art.planks(left, top, side, side, WOOD, left, 9).rect(left, top + 4, side, 3, rgbOf("#3f2a22")).rect(left, top + side - 7, side, 3, rgbOf("#3f2a22")).bar(left + 5, top + side - 9, left + side - 6, top + 8, 4, WOOD);
    };
    art.shadowBox(6, 72, 88, 8);
    crate(4, 38, 38);
    crate(46, 34, 42);
    crate(22, 4, 36);
    return {picture: art, columns: 3, rows: 1, belowPx: BELOW_PX};
}

function spool(): Fixture {
    const art = work(2, 72);
    art.shadow(34, 62, 28, 7).ellipse(32, 52, 29, 12, rgbOf("#3f2a22")).ellipse(32, 51, 27, 10, rgbOf("#a9784f")).tank(12, 22, 40, 26, RED);
    for (let turn = 0; turn < 6; turn++) art.band(12, 24 + turn * 4, 40, 1, RED);
    art.ellipse(32, 20, 29, 12, rgbOf("#3f2a22")).ellipse(32, 19, 27, 10, rgbOf("#d2a273")).ellipse(32, 19, 15, 5, rgbOf("#a9784f")).ellipse(32, 19, 6, 2.5, rgbOf("#3f2a22"));
    return {picture: art, columns: 2, rows: 1, belowPx: BELOW_PX};
}

function railAcross(): Fixture {
    const art = work(4, 34);
    art.rect(0, 4, 128, 5, rgbOf("#5f431a")).rect(0, 5, 128, 3, rgbOf("#f2c13c")).rect(0, 5, 128, 1, rgbOf("#ffe68a")).rect(0, 17, 128, 4, rgbOf("#5f431a")).rect(0, 18, 128, 2, rgbOf("#c48d22"));
    for (let post = 2; post < 128; post += 32) art.box(post, 0, 7, 32, YELLOW);
    return {picture: art, columns: 4, rows: NO_TILES, belowPx: NO_TILES, shiftPx: -24};
}

function fence(): Fixture {
    const art = work(4, 40);
    art.shadowBox(0, 32, 128, 6).rect(0, 10, 128, 6, rgbOf("#3f2a22")).rect(0, 11, 128, 4, rgbOf("#a9784f")).rect(0, 11, 128, 1, rgbOf("#d2a273")).rect(0, 22, 128, 6, rgbOf("#3f2a22")).rect(0, 23, 128, 4, rgbOf("#a9784f")).rect(0, 23, 128, 1, rgbOf("#d2a273"));
    for (let post = 4; post < 128; post += 32) art.box(post, 2, 9, 33, WOOD);
    return {picture: art, columns: 4, rows: 1, belowPx: NO_TILES};
}

function scarecrow(): Fixture {
    const art = work(3, 104);
    art.shadow(50, 94, 20, 6).box(44, 30, 8, 64, WOOD).bar(14, 48, 82, 48, 6, WOOD).box(30, 42, 36, 30, RED).ball(48, 28, 15, 14, BRASSY).rect(41, 26, 4, 5, rgbOf("#3b3238")).rect(51, 26, 4, 5, rgbOf("#3b3238")).rect(43, 35, 11, 2, rgbOf("#3b3238")).box(28, 12, 40, 6, WOOD).box(36, 2, 24, 12, WOOD);
    return {picture: art, columns: 1, rows: 1, belowPx: BELOW_PX};
}

function railDown(): Fixture {
    const art = work(1, 140);
    for (const left of [18]) art.rect(left, 6, 8, 128, rgbOf("#5f431a")).rect(left + 1, 6, 6, 128, rgbOf("#f2c13c")).rect(left + 1, 6, 2, 128, rgbOf("#ffe68a"));
    for (let post = 0; post < 128; post += 32) art.box(16, post, 12, 14, YELLOW);
    return {picture: art, columns: 1, rows: NO_TILES, belowPx: NO_TILES};
}

function pipeShade(): Fixture {
    return {picture: new Metalwork(256, 92).shadowBox(0, 8, 256, 80), columns: 8, rows: NO_TILES, belowPx: NO_TILES};
}

function steelRoof(seed: number): Fixture {
    const art = work(4, 128);
    for (let row = 0; row < 4; row++) for (let column = 0; column < 2; column++) art.box(column * 64, row * 32, 64, 32, row % 2 === column ? ["#1f4a53", "#2b646d", "#3a7f87", "#5fa5a8"] : ["#1f4a53", "#2b646d", "#347780", "#5297a0"]).rect(column * 64 + 6, row * 32 + 6, 3, 3, rgbOf("#8fd0cd")).rect(column * 64 + 54, row * 32 + 6, 3, 3, rgbOf("#8fd0cd"));
    art.moss(seed, 18, 16, 88, 92, 1 + seed % 3, 11);
    return {picture: art, columns: 4, rows: NO_TILES, belowPx: NO_TILES, isOverhead: true};
}

function hallRoof(seed: number, light: WindowLight): Fixture {
    const art = work(4, 128), roof: Tones = ["#3c2230", "#8b4a42", "#b9654f", "#de9068"];
    for (const left of [0, 64]) {
        for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) {
            const row = Math.floor(y / 8), isGlass = x >= 42, along = (y + 128) % 32;
            if (isGlass) art.put(left + x, y, rgbOf(x < 45 || x > 60 || along < 3 ? "#35525c" : (x + y * 0.6) % 32 < 9 ? "#d2f2ea" : light === WindowLight.On && hashedTile(left, row, seed) ? "#ffd987" : "#82bfc4"));
            else art.put(left + x, y, rgbOf(x < 2 ? roof[3] : x > 38 ? roof[0] : x % 8 === 0 ? roof[1] : x % 8 === 1 ? roof[3] : y % 64 === 0 ? roof[1] : roof[2]));
        }
    }
    art.moss(seed, 16, 16, 90, 92, 2 + seed % 4, 10);
    return {picture: art, columns: 4, rows: NO_TILES, belowPx: NO_TILES, isOverhead: true};
}

function hashedTile(left: number, row: number, seed: number): boolean {
    return (left / 64 * 3 + Math.floor(row / 4) * 5 + seed) % 7 === 0;
}

function roofEdge(): Fixture {
    const art = work(4, 20);
    art.box(0, 0, 128, 14, ["#3c2230", "#8a6a50", "#d9b88c", "#f8e3b8"]).shadowBox(0, 14, 128, 6);
    for (let bolt = 8; bolt < 128; bolt += 16) art.rect(bolt, 5, 3, 3, rgbOf("#8a6a50"));
    return {picture: art, columns: 4, rows: NO_TILES, belowPx: NO_TILES, isOverhead: true};
}

function doorway(): Fixture {
    const art = work(6, 72);
    art.box(0, 8, 192, 18, YELLOW).box(0, 8, 10, 62, IRON).box(182, 8, 10, 62, IRON);
    for (let stripe = 0; stripe < 11; stripe++) for (let y = 0; y < 14; y++) art.rect(12 + stripe * 16 + Math.floor((14 - y) / 2), 10 + y, 8, 1, rgbOf("#332c30"));
    art.rect(10, 26, 172, 9, rgbOf("#1b1722"), 120).moss(44, 4, 4, 60, 8, 3, 8).moss(45, 130, 4, 50, 8, 3, 8);
    return {picture: art, columns: 6, rows: NO_TILES, belowPx: NO_TILES, isOverhead: true};
}

function gateFront(): Fixture {
    const art = work(34, 250), middle = 34 * 16;
    art.box(0, 92, 1088, 150, TEAL).box(0, 84, 1088, 16, BRASSY);
    for (let panel = 0; panel < 17; panel++) {
        const left = panel * 64;
        if (Math.abs(left + 32 - middle) < 130) continue;
        art.box(left + 4, 112, 56, 96, ["#1b3a42", "#285b64", "#37787f", "#5fa5a8"]).box(left + 16, 124, 32, 52, IRON);
        for (let slat = 0; slat < 5; slat++) art.rect(left + 20, 130 + slat * 9, 24, 4, rgbOf(slat % 2 === 0 ? "#91878b" : "#2a2529"));
    }
    art.ellipse(middle, 122, 168, 118, rgbOf("#1b3a42")).ellipse(middle, 124, 162, 113, rgbOf("#4b949a")).ellipse(middle, 126, 152, 104, rgbOf("#2f6a73")).rect(middle - 168, 128, 336, 114, rgbOf("#1b3a42")).rect(middle - 162, 128, 324, 114, rgbOf("#4b949a")).rect(middle - 152, 128, 304, 114, rgbOf("#2f6a73"));
    art.cog(middle, 84, 76, 14, 0.1, 1, BRASSY, 0.4).cog(middle, 84, 26, 9, 0, 1, RED, 0.4);
    for (const side of [-1, 1]) art.cog(middle + side * 120, 138, 30, 10, 0.2, 1, COPPER, 0.35).ball(middle + side * 120, 190, 13, 13, YELLOW).ball(middle + side * 120, 190, 7, 7, CREAM);
    art.rect(middle - 104, 150, 208, 92, rgbOf("#1b3a42"));
    for (const x of [90, 330, 700, 940]) art.moss(x, x, 82, 90, 8, 7, 12);
    art.moss(41, 0, 232, 400, 8, 22, 11).moss(42, 690, 232, 390, 8, 22, 11);
    return {picture: art, columns: 34, rows: 4, belowPx: BELOW_PX};
}

function plain(picture: Picture, columns: number, rows: number, belowPx: number): Fixture {
    return {picture, columns, rows, belowPx};
}

export const FIXTURES = {
    gateFront, forge, kitchen, mechanic, healer, carpenter, store, jobBoard, well, chimneyRed: () => chimney(300, ["#4a2420", "#8d4434", "#bb6244", "#dd8a64"], 26), chimneyPale: () => chimney(260, CREAM, 27), cooler, buriedCog,
    hutCopper: () => hut(COPPER, TEAL, 28), hutCream: () => hut(CREAM, RED, 29), hutTeal: () => hut(TEAL, BRASSY, 30),
    stallRed: () => stall(RED, 1), stallTeal: () => stall(TEAL, 2), stallYellow: () => stall(YELLOW, 3), stallGreen: () => stall(VERDIGRIS, 4),
    pipeLongA: () => pipeLong(51), pipeLongB: () => pipeLong(52), pipeLongC: () => pipeLong(53), pipeTallA: () => pipeTall(54), pipeTallB: () => pipeTall(55), pipeTallC: () => pipeTall(56), pipeEndRight: () => pipeMouth(PipeWay.Right, 57), pipeEndLeft: () => pipeMouth(PipeWay.Left, 58),
    pipeRightDown: () => pipeElbow(PipeWay.Right, PipeWay.Down, 59), pipeLeftDown: () => pipeElbow(PipeWay.Left, PipeWay.Down, 60), pipeRightUp: () => pipeElbow(PipeWay.Right, PipeWay.Up, 61), pipeLeftUp: () => pipeElbow(PipeWay.Left, PipeWay.Up, 62), pipeArch: () => pipeArch(63), pipeLeg,
    gantry, gantryLeg, turbineTower, crane, pillarFoot, campfire, cart, waterPump, postForest: () => gatePost(VERDIGRIS), postHalls: () => gatePost(YELLOW), postUnder: () => gatePost(IRON), postHeights: () => gatePost(SLATE), tentRed: () => tent(RED, 64), tentTeal: () => tent(TEAL, 65), tentCream: () => tent(CREAM, 66),
    gateForest: () => gateBeam(VERDIGRIS, "wood", {plate: WOOD, x: "#9bd062", o: "#fff6dc"}, 71, GateBeam.Plain), gateHalls: () => gateBeam(YELLOW, "cog", {plate: RED, x: "#ffe68a", o: "#5a2420"}, 73, GateBeam.Striped), gateUnder: () => gateBeam(IRON, "down", {plate: YELLOW, x: "#332c30", o: "#332c30"}, 75, GateBeam.Striped), gateHeights: () => gateBeam(SLATE, "wind", {plate: CREAM, x: "#626788", o: "#4b949a"}, 77, GateBeam.Plain),
    furnace, piston, tankRed: () => tankHouse(RED, 31), tankTeal: () => tankHouse(VERDIGRIS, 32), brokenEngine, bench, barrels, crates, spool, railAcross, fence, scarecrow,
    railDown, railAcrossNear: () => ({...railAcross(), isOverhead: true, shiftPx: -30}), pipeShade, steelRoofA: () => steelRoof(37), steelRoofB: () => steelRoof(38),
    doorway, hallRoofA: () => hallRoof(33, WindowLight.On), hallRoofB: () => hallRoof(34, WindowLight.Off), hallRoofC: () => hallRoof(36, WindowLight.Off), roofEdge,
    signForest: () => signpost("wood", VERDIGRIS, "#f4fffa", "#3f2a22"), signHalls: () => signpost("cog", RED, "#ffe68a", "#5a2420"), signHeights: () => signpost("wind", SLATE, "#ffffff", "#8fccc6"), signUnder: () => signpost("down", YELLOW, "#332c30", "#332c30"), signFields: () => signpost("wheat", WOOD, "#ffe68a", "#fff6dc"), signTown: () => signpost("hammer", TEAL, "#ffdd8c", "#fff6dc"), signDanger: () => signpost("fire", YELLOW, "#d9604a", "#ffffff"),
    boiler: () => plain(boiler(), 4, 3, BELOW_PX), crank: () => plain(crank(), 1, 1, NO_TILES), gate: () => plain(gate(), 6, 4, NO_TILES),
} satisfies Readonly<Record<string, () => Fixture>>;

export type FixtureName = keyof typeof FIXTURES;

const SPLIT_PX = 6;

export function picturePlaceOf({picture, columns, rows, belowPx, shiftPx = 0}: Fixture, left: number, top: number): PicturePlace {
    return {leftPx: Math.round(left * TILE_PX + (columns * TILE_PX - picture.widthPx) / 2), topPx: (rows === NO_TILES ? top * TILE_PX : (top + rows) * TILE_PX + belowPx - picture.heightPx) + shiftPx};
}

export function splitRowOf({picture, rows, belowPx, isOverhead = false}: Fixture): number {
    if (isOverhead) return picture.heightPx;
    return rows === NO_TILES ? NO_TILES : Math.max(NO_TILES, picture.heightPx - belowPx - rows * TILE_PX + SPLIT_PX);
}

function turbineBlades(turnRad: number): Picture {
    const art = new Metalwork(184, 184);
    for (let blade = 0; blade < 3; blade++) {
        const angle = turnRad + blade / 3 * 2 * Math.PI;
        for (let step = 8; step < 88; step++) {
            const wide = step < 24 ? 3 + step * 0.16 : 7.5 - (step - 24) * 0.085, x = 92 + Math.cos(angle) * step, y = 92 + Math.sin(angle) * step;
            art.ellipse(x, y, wide, wide, rgbOf(step > 72 ? "#d9604a" : "#eee9dd"));
        }
    }
    return art.outline(rgbOf("#5b5658")).ball(92, 92, 9, 9, TEAL).ball(92, 92, 4, 4, BRASSY);
}

function turningCog(turnRad: number): Picture {
    return new Metalwork(104, 104).cog(52, 52, 46, 12, turnRad, 1, BRASSY, 0.36).cog(52, 52, 15, 8, -turnRad, 1, IRON, 0.3);
}

const TURN_FRAMES = 8;

function turning(draw: (turnRad: number) => Picture, sides: number): readonly Picture[] {
    return Array.from({length: TURN_FRAMES}, (_, frame) => draw(frame / TURN_FRAMES * 2 * Math.PI / sides));
}

export const MOVING_PICTURES = {
    turbineBlades: {frameMs: 90, pictures: () => turning(turbineBlades, 3)},
    turningCog: {frameMs: 130, pictures: () => turning(turningCog, 12)},
} as const;

export type MovingName = keyof typeof MOVING_PICTURES;

export const MOVING_ON: Partial<Readonly<Record<FixtureName, {readonly moving: MovingName, readonly xPx: number, readonly yPx: number}>>> = {
    turbineTower: {moving: "turbineBlades", xPx: 64, yPx: 30},
    mechanic: {moving: "turningCog", xPx: 176, yPx: 54},
};

export const SMOKE_ON: Partial<Readonly<Record<FixtureName, {readonly effect: "smoke" | "steam", readonly xPx: number, readonly yPx: number}>>> = {
    forge: {effect: "smoke", xPx: 165, yPx: 0}, kitchen: {effect: "steam", xPx: 212, yPx: 50}, chimneyRed: {effect: "smoke", xPx: 64, yPx: 8}, chimneyPale: {effect: "smoke", xPx: 64, yPx: 8}, cooler: {effect: "steam", xPx: 112, yPx: 14},
    hutCream: {effect: "smoke", xPx: 94, yPx: 8}, furnace: {effect: "smoke", xPx: 96, yPx: 0},
};

export function smokePuff(): Picture {
    const art = new Metalwork(20, 20);
    return art.ellipse(10, 10, 9, 8, rgbOf("#e9e6e0"), 150).ellipse(8, 8, 6, 5, rgbOf("#ffffff"), 170);
}

export function blownLeaf(): Picture {
    return new Metalwork(6, 5).rect(1, 1, 4, 2, rgbOf("#d6ea7c")).rect(2, 3, 2, 1, rgbOf("#8fb843")).put(0, 2, rgbOf("#b2d357")).put(5, 1, rgbOf("#b2d357"));
}

export function seedFluff(): Picture {
    return new Metalwork(4, 4).rect(1, 0, 2, 4, rgbOf("#ffffff"), 200).rect(0, 1, 4, 2, rgbOf("#ffffff"), 200);
}

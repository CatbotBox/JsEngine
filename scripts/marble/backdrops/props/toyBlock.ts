import {Color} from "../color";
import {smoothstep} from "../noise";
import {box, length2, Shape} from "../shapes";
import {Material} from "../surface";
import {wood, WoodTones} from "./wood";

const ROUND_SHARE = 0.13;
const FRAME_OUTER = 0.84;
const FRAME_INNER = 0.66;
const SYMBOL_SIZE = 0.42;
const EDGE = 0.03;
const TRIANGLE = {slope: 0.866, size: 0.6};
const CROSS_ARM = 1 / 3;
const HOOP = {radius: 0.75, half: 0.28};
const TRIANGLE_SYMBOL = 1;
const CROSS_SYMBOL = 2;
const SYMBOLS = 4;

export function toyBlock(half: number): Shape {
    return box(half, half, half, half * ROUND_SHARE);
}

export function blockPaint(half: number, tones: WoodTones, color: Color, seed: number): Material {
    const bare = wood(tones, seed);
    return surface => {
        bare(surface);
        const ax = Math.abs(surface.x), ay = Math.abs(surface.y), az = Math.abs(surface.z);
        const isTop = ay >= ax && ay >= az, isSide = !isTop && ax >= az;
        const u = (isSide ? surface.y : surface.x) / half, v = (isTop || isSide ? surface.z : surface.y) / half;
        const edge = Math.max(Math.abs(u), Math.abs(v));
        const frame = smoothstep(FRAME_INNER - EDGE, FRAME_INNER, edge) * (1 - smoothstep(FRAME_OUTER, FRAME_OUTER + EDGE, edge));
        const symbol = (seed + (isTop ? 0 : isSide ? 1 : 2)) % SYMBOLS;
        surface.blend(color, Math.max(frame, 1 - smoothstep(0, EDGE, symbolDistance(symbol, u, v))));
    };
}

function symbolDistance(symbol: number, u: number, v: number): number {
    const au = Math.abs(u), av = Math.abs(v);
    if (symbol === 0) return length2(u, v) - SYMBOL_SIZE;
    if (symbol === TRIANGLE_SYMBOL) return Math.max(au * TRIANGLE.slope + v * 0.5, -v) - SYMBOL_SIZE * TRIANGLE.size;
    if (symbol === CROSS_SYMBOL) return Math.min(Math.max(au - SYMBOL_SIZE, av - SYMBOL_SIZE * CROSS_ARM), Math.max(av - SYMBOL_SIZE, au - SYMBOL_SIZE * CROSS_ARM));
    return Math.abs(length2(u, v) - SYMBOL_SIZE * HOOP.radius) - SYMBOL_SIZE * HOOP.half;
}

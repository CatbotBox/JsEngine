import {paint} from "../color";
import {box, boxDistance, cylinderDistance, length2, Shape, shape, smoothUnion} from "../shapes";
import {BRUSHED_METAL, LACQUER, Material} from "../surface";
import {wood, WoodTones} from "./wood";

const RULER_THICKNESS = 0.14;
const RULER_INK = paint(0x2a2018);
const TICK_SPACING = 0.8;
const TICKS_PER_MARK = 5;
const TICK_HALF_WIDTH = 0.11;
const CURL_PITCH = 0.5;
const CURL_THICKNESS = 0.045;
const CURL_STEP = 0.6;
const JAR_WALL = 0.16;
const STEEL = paint(0xaeb8c8);
const RULER_ROUND = 0.05;
const RULER_WOOD_SEED = 5;
const TICK_LENGTH = {mark: 0.85, plain: 0.45};
const CURL_CORE = 0.3;
const CURL_WAVE = {base: 0.75, depth: 0.25, perTurn: 3, perUnit: 2};
const JAR_LIP = 0.15;
const JAR_ROUNDS = {outside: 0.1, hollow: 0.05};
const HANDLE = {radius: 0.62, bulge: 0.1, bulgeShift: 0.6, bulgeFrequency: 1.5, center: 0.55, half: 0.45, round: 0.3, end: 0.16};
const BLADE = {center: 0.42, half: 0.58, drop: 0.15, halfY: 0.12, halfZ: 0.5, round: 0.04};
const CHISEL_REACH = 0.75;
const CHISEL_WOOD_SEED = 9;
const TOP = {height: 1.3, slope: 1.1, slopeScale: 0.67, rim: 0.94, stemCenter: 0.7, stemRadius: 0.13, stemHalf: 0.6, stemRound: 0.06, blend: 0.25};
const TURNED_STEP = 0.85;
const TWO_PI = 2 * Math.PI;

export function ruler(halfLength: number, halfWidth: number): Shape {
    return box(halfLength, RULER_THICKNESS, halfWidth, RULER_ROUND);
}

export function rulerPaint(halfWidth: number, tones: WoodTones): Material {
    const bare = wood(tones, RULER_WOOD_SEED);
    return surface => {
        bare(surface);
        const tick = Math.round(surface.x / TICK_SPACING);
        const length = tick % TICKS_PER_MARK === 0 ? TICK_LENGTH.mark : TICK_LENGTH.plain;
        if (Math.abs(surface.x - tick * TICK_SPACING) < TICK_HALF_WIDTH && halfWidth - surface.z < length * halfWidth) surface.setColor(RULER_INK);
    };
}

export function shaving(radius: number, halfWidth: number): Shape {
    return shape(radius, halfWidth, radius, (x, y, z) => {
        const reach = length2(x, z), turn = Math.atan2(z, x) / TWO_PI;
        const coil = ((reach / CURL_PITCH - turn) % 1 + 1) % 1 - 0.5;
        const ribbon = Math.abs(coil) * CURL_PITCH - CURL_THICKNESS;
        const waist = halfWidth * (CURL_WAVE.base + CURL_WAVE.depth * Math.sin(CURL_WAVE.perTurn * turn * TWO_PI + reach * CURL_WAVE.perUnit));
        return Math.max(ribbon, reach - radius + CURL_THICKNESS, radius * CURL_CORE - reach, Math.abs(y) - waist);
    }, CURL_STEP);
}

export function jar(radius: number, halfHeight: number): Shape {
    return shape(radius + JAR_LIP, halfHeight, radius + JAR_LIP, (x, y, z) => {
        const outside = cylinderDistance(x, y, z, radius, halfHeight, JAR_ROUNDS.outside);
        const hollow = cylinderDistance(x, y - JAR_WALL * 2, z, radius - JAR_WALL, halfHeight, JAR_ROUNDS.hollow);
        const lip = length2(length2(x, z) - radius, y - halfHeight + JAR_LIP) - JAR_LIP;
        return Math.min(Math.max(outside, -hollow), lip);
    });
}

export function chisel(halfLength: number): Shape {
    return shape(halfLength, CHISEL_REACH, CHISEL_REACH, (x, y, z) => {
        const bulge = HANDLE.radius + HANDLE.bulge * Math.cos((x + halfLength * HANDLE.bulgeShift) * HANDLE.bulgeFrequency);
        const handle = cylinderDistance(y, x + halfLength * HANDLE.center, z, bulge, halfLength * HANDLE.half, HANDLE.round);
        const blade = boxDistance(x - halfLength * BLADE.center, y + BLADE.drop, z, halfLength * BLADE.half, BLADE.halfY, BLADE.halfZ, BLADE.round);
        return Math.min(handle, blade);
    }, TURNED_STEP);
}

export function chiselPaint(halfLength: number, tones: WoodTones): Material {
    const handle = wood(tones, CHISEL_WOOD_SEED, LACQUER);
    return surface => {
        if (surface.x < -halfLength * HANDLE.end) return handle(surface);
        surface.setColor(STEEL);
        surface.setFinish(BRUSHED_METAL);
    };
}

export function spinningTop(radius: number): Shape {
    return shape(radius, radius * TOP.height, radius, (x, y, z) => {
        const reach = length2(x, z);
        const body = Math.max((reach + Math.abs(y) * TOP.slope - radius) * TOP.slopeScale, reach - radius * TOP.rim);
        return smoothUnion(body, cylinderDistance(x, y - radius * TOP.stemCenter, z, radius * TOP.stemRadius, radius * TOP.stemHalf, TOP.stemRound), TOP.blend);
    }, TURNED_STEP);
}

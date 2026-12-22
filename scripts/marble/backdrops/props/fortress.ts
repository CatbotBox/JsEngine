import {boxDistance, cylinderDistance, length2, Shape, shape} from "../shapes";

const TWO_PI = 2 * Math.PI;
const PARAPET_HALF = 0.28;
const MERLON_HALF_Y = 0.55;
const MERLON_PITCH = 1.5;
const MERLON_HALF = 0.45;
const WALK_DEPTH = 0.6;
const CROWN_SPREAD = 1.12;
const CROWN_HALF_Y = 0.55;
const EAVES = 1.22;
const WALL_ROUND = 0.08;
const CROWN_ROUND = 0.06;
const WALK_ROUND = 0.04;
const FORTRESS_STEP = 0.9;
const SPIRE_STEP = 0.75;

export function keep(halfX: number, halfY: number, halfZ: number): Shape {
    return shape(halfX, halfY + MERLON_HALF_Y, halfZ, (x, y, z) => {
        const body = boxDistance(x, y, z, halfX, halfY, halfZ, WALL_ROUND);
        const walk = boxDistance(x, y - halfY, z, halfX - PARAPET_HALF * 2, WALK_DEPTH, halfZ - PARAPET_HALF * 2, WALK_ROUND);
        const alongX = Math.abs(x - Math.round(x / MERLON_PITCH) * MERLON_PITCH) - MERLON_HALF, alongZ = Math.abs(z - Math.round(z / MERLON_PITCH) * MERLON_PITCH) - MERLON_HALF;
        const edgeX = Math.abs(Math.abs(x) - halfX + PARAPET_HALF) - PARAPET_HALF, edgeZ = Math.abs(Math.abs(z) - halfZ + PARAPET_HALF) - PARAPET_HALF;
        const merlons = Math.max(Math.min(Math.max(alongX, edgeZ), Math.max(alongZ, edgeX)), Math.abs(y - halfY) - MERLON_HALF_Y, Math.abs(x) - halfX, Math.abs(z) - halfZ);
        return Math.min(Math.max(body, -walk), merlons);
    }, FORTRESS_STEP);
}

export function roundTower(radius: number, halfY: number): Shape {
    const outer = radius * CROWN_SPREAD, merlons = Math.round(TWO_PI * outer / MERLON_PITCH);
    return shape(outer, halfY + MERLON_HALF_Y, outer, (x, y, z) => {
        const away = length2(x, z), sector = TWO_PI / merlons, angle = Math.atan2(z, x), turn = angle - Math.round(angle / sector) * sector;
        const shaft = cylinderDistance(x, y + CROWN_HALF_Y, z, radius, halfY - CROWN_HALF_Y, WALL_ROUND);
        const crown = cylinderDistance(x, y - halfY + CROWN_HALF_Y, z, outer, CROWN_HALF_Y, CROWN_ROUND);
        const walk = cylinderDistance(x, y - halfY, z, outer - PARAPET_HALF * 2, WALK_DEPTH, WALK_ROUND);
        const ring = Math.abs(away - outer + PARAPET_HALF) - PARAPET_HALF;
        const teeth = Math.max(ring, away * Math.abs(Math.sin(turn)) - MERLON_HALF, Math.abs(y - halfY) - MERLON_HALF_Y);
        return Math.min(shaft, Math.max(crown, -walk), teeth);
    }, FORTRESS_STEP);
}

export function spire(radius: number, halfY: number): Shape {
    const reach = radius * EAVES, slope = Math.cos(Math.atan2(reach, 2 * halfY));
    return shape(reach, halfY, reach, (x, y, z) => {
        const cone = (length2(x, z) - reach * (halfY - y) / (2 * halfY)) * slope;
        return Math.max(cone, -halfY - y);
    }, SPIRE_STEP);
}

export function stairway(halfLength: number, halfY: number, halfWidth: number, steps: number): Shape {
    const tread = 2 * halfLength / steps, riser = 2 * halfY / steps;
    return shape(halfLength, halfY, halfWidth, (x, y, z) => {
        const step = Math.floor((x + halfLength) / tread);
        const surfaceY = -halfY + (step + 1) * riser, nextX = (step + 1) * tread - halfLength;
        const flight = Math.min(y - surfaceY, Math.max(y - surfaceY - riser, nextX - x));
        return Math.max(flight, Math.abs(z) - halfWidth);
    }, SPIRE_STEP);
}

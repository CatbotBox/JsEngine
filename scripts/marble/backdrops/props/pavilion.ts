import {Color} from "../color";
import {smoothstep} from "../noise";
import {boxDistance, cylinderDistance, hexagonDistance, length2, Shape, shape} from "../shapes";
import {Material, SATIN} from "../surface";

const TWO_PI = 2 * Math.PI;
const ROOF_SIDES = 6;
const TILES = {base: 0.75, depth: 0.35, frequency: 9};
const RIDGE = {inner: 0.1, outer: 0.2};
const SLAT = {pitch: 0.42, halfX: 0.16, halfY: 0.06, halfZ: 0.5, round: 0.02};
const RAIL = {lift: 0.4, side: 0.52, radius: 0.07};
const BRIDGE_HALF_WIDTH = 0.62;
const BRIDGE_HEADROOM = 0.5;
const BRIDGE_STEP = 0.7;
const ROOF = {reach: 1.2, eaves: 1.02, narrowing: 0.95, curve: 0.55, slopeScale: 0.7, floor: 0.98, top: 0.75, step: 0.6};
const FINIAL = {center: 0.6, radius: 0.08, half: 0.38, round: 0.05};

export function roofPaint(tile: Color, ridge: Color): Material {
    return surface => {
        const sector = TWO_PI / ROOF_SIDES, angle = Math.atan2(surface.z, surface.x), turn = angle - Math.round(angle / sector) * sector;
        const away = length2(surface.x, surface.z);
        surface.setColor(tile);
        surface.shade(TILES.base + TILES.depth * Math.abs(Math.sin(away * TILES.frequency)));
        surface.blend(ridge, 1 - smoothstep(RIDGE.inner, RIDGE.outer, away * Math.abs(Math.sin(turn))));
        surface.setFinish(SATIN);
    };
}

export function plankBridge(halfLength: number, sag: number): Shape {
    return shape(halfLength, sag + BRIDGE_HEADROOM, BRIDGE_HALF_WIDTH, (x, y, z) => {
        const floorY = y + sag * (1 - (x / halfLength) ** 2);
        const slat = boxDistance(x - Math.round(x / SLAT.pitch) * SLAT.pitch, floorY, z, SLAT.halfX, SLAT.halfY, SLAT.halfZ, SLAT.round);
        const rail = length2(floorY - RAIL.lift, Math.abs(z) - RAIL.side) - RAIL.radius;
        return Math.max(Math.min(slat, rail), Math.abs(x) - halfLength);
    }, BRIDGE_STEP);
}

export function pavilionRoof(radius: number, height: number): Shape {
    return shape(radius * ROOF.reach, height, radius * ROOF.reach, (x, y, z) => {
        const rise = Math.max(0, Math.min(1, (y + height) / (2 * height)));
        const flare = radius * (ROOF.eaves - ROOF.narrowing * Math.pow(rise, ROOF.curve));
        const roof = Math.max((hexagonDistance(x, z, flare)) * ROOF.slopeScale, -height * ROOF.floor - y, y - height * ROOF.top);
        return Math.min(roof, cylinderDistance(x, y - height * FINIAL.center, z, radius * FINIAL.radius, height * FINIAL.half, FINIAL.round));
    }, ROOF.step);
}

import {clamp01, smoothstep} from "../boards/noise";
import {shaded} from "../boards/surfaceImage";
import type {Rgb} from "../boards/surfaceImage";
import {SIDE_HEIGHT_PER_LENGTH, TOP_WIDTH_PER_LENGTH} from "../boards/wallBlocks";
import {woodSide, woodTop} from "../boards/woodWallPainters";
import type {Point3} from "../meshWriter";
import {dot} from "../vectors";
import {brightened, lengthOf, lit, moved, normalized} from "./iconView";
import type {IconLight} from "./iconView";

export interface BoardHit {
    readonly distance: number;
    readonly color: () => Rgb;
}

export interface IconBoard {
    readonly backWallZ: number;
    readonly leftWallX: number;
}

interface WallBox {
    readonly low: Point3;
    readonly high: Point3;
    readonly alongAxis: number;
}

interface BoxHit {
    readonly distance: number;
    readonly axis: number;
    readonly side: number;
}

const X = 0, Y = 1, Z = 2;
const FAR_UNITS = 40;
const SURFACE_LIFT_UNITS = 1e-3;
const HALF = 0.5;
export const MARBLE_CENTRE: Point3 = [0, 1, 0];
export const FLOOR_COLOR: Rgb = [0.2, 0.37, 0.58];
const WALL_COLOR: Rgb = [0.88, 0.9, 0.72];
const TABLE_COLOR: Rgb = [0.055, 0.075, 0.17];
const FLOOR_GAIN = 1.3;
const WALL_GAIN = 0.98;
const WALL = {thickness: 0.95, height: 0.9};
const TILE = {units: 2.3, shiftX: 1.5, shiftZ: 1.05, light: 0.91, dark: 0.76, groove: 0.6, shine: 1.22, grooveUnits: 0.045};
const BOUNCED: Rgb = [0.2, 0.17, 0.14];
const ARRIS_UNITS = 0.05;
const ARRIS_LIGHT = 1.18;
const SHADOW = {marble: 0.72, marbleEdge: [0.82, 1.08], wall: 0.6, sunSpread: 0.14, samplesPerAxis: 7} as const;
const CONTACT = {darkness: 0.85, wallReach: 0.9, wallDarkness: 0.45};
const CAUSTIC = {radius: 0.42, start: [0.6, 1.2], strength: 1.3} as const;

function boxHit(origin: Point3, direction: Point3, {low, high}: WallBox): BoxHit | undefined {
    let near = 0, far = FAR_UNITS, axis = Y;
    for (const each of [X, Y, Z]) {
        const inverse = 1 / direction[each], a = (low[each] - origin[each]) * inverse, b = (high[each] - origin[each]) * inverse;
        if (Math.min(a, b) > near) {
            near = Math.min(a, b);
            axis = each;
        }
        far = Math.min(far, Math.max(a, b));
    }
    return near > 0 && near < far ? {distance: near, axis, side: -Math.sign(direction[axis])} : undefined;
}

function wallsOf({backWallZ, leftWallX}: IconBoard): readonly WallBox[] {
    const {thickness, height} = WALL;
    return [
        {low: [leftWallX, 0, backWallZ - thickness], high: [FAR_UNITS, height, backWallZ], alongAxis: X},
        {low: [leftWallX - thickness, 0, backWallZ - thickness], high: [leftWallX, height, FAR_UNITS], alongAxis: Z},
    ];
}

function sunShare(point: Point3, walls: readonly WallBox[], {toSun}: IconLight): number {
    const steps = SHADOW.samplesPerAxis, last = steps - 1;
    const reaches = (column: number, row: number): boolean => {
        const spread = (step: number): number => (step / last - HALF) * SHADOW.sunSpread, toSample = normalized([toSun[X] + spread(column), toSun[Y], toSun[Z] + spread(row)]);
        return walls.every(wall => boxHit(point, toSample, wall) === undefined);
    };
    const corners = [reaches(0, 0), reaches(last, 0), reaches(0, last), reaches(last, last)];
    if (corners.every(isOpen => isOpen)) return 1;
    if (!corners.some(isOpen => isOpen)) return 1 - SHADOW.wall;
    let open = 0;
    for (let row = 0; row < steps; row++) for (let column = 0; column < steps; column++) if (reaches(column, row)) open++;
    return 1 - SHADOW.wall * (1 - open / (steps * steps));
}

function surfaceLight(point: Point3, normal: Point3, walls: readonly WallBox[], light: IconLight): Rgb {
    const toMarble = moved(MARBLE_CENTRE, point, -1), distanceSquared = dot(toMarble, toMarble), facing = clamp01(dot(normal, normalized(toMarble)));
    const contact = 1 - CONTACT.darkness * clamp01(facing / distanceSquared), sunward = clamp01(dot(normal, light.toSun));
    const behind = moved(point, MARBLE_CENTRE, -1), along = -dot(behind, light.toSun), across = lengthOf(moved(behind, light.toSun, along));
    const marbleShade = along > 0 ? SHADOW.marble * (1 - smoothstep(SHADOW.marbleEdge[0], SHADOW.marbleEdge[1], across)) : 0;
    const caustic = Math.exp(-((across / CAUSTIC.radius) ** 2)) * smoothstep(CAUSTIC.start[0], CAUSTIC.start[1], along) * CAUSTIC.strength;
    const sun = sunShare(moved(point, normal, SURFACE_LIFT_UNITS), walls, light) * sunward * (1 - marbleShade + caustic);
    return brightened(brightened(shaded(light.ambient, contact), light.sun, sun), BOUNCED, 1 - normal[Y]);
}

function floorColorAt(x: number, z: number): Rgb {
    const column = Math.floor((x + TILE.shiftX) / TILE.units), row = Math.floor((z + TILE.shiftZ) / TILE.units);
    const inX = x + TILE.shiftX - column * TILE.units, inZ = z + TILE.shiftZ - row * TILE.units, last = TILE.units - TILE.grooveUnits;
    const face = (column + row) % 2 === 0 ? TILE.light : TILE.dark;
    const shade = inX < TILE.grooveUnits || inZ > last ? face * TILE.groove : inZ < TILE.grooveUnits || inX > last ? face * TILE.shine : face;
    return shaded(FLOOR_COLOR, shade * FLOOR_GAIN);
}

function wallColorAt(point: Point3, {low, high, alongAxis}: WallBox, axis: number): Rgb {
    const acrossAxis = X + Z - alongAxis, across = (point[acrossAxis] - low[acrossAxis]) / WALL.thickness, up = point[Y] / WALL.height, along = point[alongAxis] + FAR_UNITS;
    const isTop = axis === Y, {color} = isTop ? woodTop(along * TOP_WIDTH_PER_LENGTH / WALL.thickness % 1, across) : woodSide(along * SIDE_HEIGHT_PER_LENGTH / WALL.height % 1, up);
    const fromArris = isTop ? Math.min(point[acrossAxis] - low[acrossAxis], high[acrossAxis] - point[acrossAxis]) : WALL.height - point[Y];
    return shaded(lit(color, WALL_COLOR), WALL_GAIN * (fromArris < ARRIS_UNITS ? ARRIS_LIGHT : 1));
}

function nearWallShade(point: Point3, {backWallZ, leftWallX}: IconBoard): number {
    const nearness = (units: number): number => 1 - CONTACT.wallDarkness * (1 - smoothstep(0, CONTACT.wallReach, units));
    return nearness(point[Z] - backWallZ) * nearness(point[X] - leftWallX);
}

export function boardHit(origin: Point3, direction: Point3, board: IconBoard, light: IconLight): BoardHit {
    const walls = wallsOf(board), floorDistance = -origin[Y] / direction[Y];
    let nearest: BoardHit = {
        distance: floorDistance,
        color: () => {
            const point = moved(origin, direction, floorDistance);
            if (point[X] < board.leftWallX || point[Z] < board.backWallZ) return TABLE_COLOR;
            return shaded(lit(floorColorAt(point[X], point[Z]), surfaceLight(point, [0, 1, 0], walls, light)), nearWallShade(point, board));
        },
    };
    for (const wall of walls) {
        const hit = boxHit(origin, direction, wall);
        if (hit === undefined || hit.distance >= nearest.distance) continue;
        nearest = {
            distance: hit.distance,
            color: () => {
                const point = moved(origin, direction, hit.distance), normal: Point3 = [hit.axis === X ? hit.side : 0, hit.axis === Y ? hit.side : 0, hit.axis === Z ? hit.side : 0];
                return lit(wallColorAt(point, wall, hit.axis), surfaceLight(point, normal, walls, light));
            },
        };
    }
    return nearest;
}


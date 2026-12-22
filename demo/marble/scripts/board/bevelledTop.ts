import {coversPoint, NO_OWNER, openWithin, ownerAt} from "./footprints";
import type {CellGrid, Footprint} from "./footprints";
import {mergedCells, NO_CELL} from "./mergedCells";
import type {Corner, Point, TexturePoint, WorldMeshBuilder} from "./worldMeshBuilder";

export interface TopSurface {
    readonly builder: WorldMeshBuilder;
    readonly material: string;
    textureAt(owner: Footprint, x: number, z: number): TexturePoint;
}

export interface BevelledTop {
    readonly owners: readonly Footprint[];
    readonly solids: readonly Footprint[];
    readonly hiddenUnder: readonly Footprint[];
    readonly grid: CellGrid;
    readonly topUnits: number;
    readonly bevelWidthUnits: number;
    readonly bevelDropUnits: number;
    readonly flat: TopSurface;
    readonly bevel: TopSurface;
}

const PROBE_UNITS = 0.002;
const UP: Point = [0, 1, 0];
const FLAT = "flat";
const BEVEL = "bevel";
const CORNER = "corner";
const KEY_SEPARATOR = "|";
const OWNER_PART = 0;
const SHAPE_PART = 1;
const FIRST_CORNER = 0;
const ONE_CORNER = 1;
const SIDES = [-1, 1] as const;

function outwardAt(solids: readonly Footprint[], x: number, z: number): Point | undefined {
    let outwardX = 0, outwardZ = 0, open = false;
    for (const sideX of SIDES) {
        for (const sideZ of SIDES) {
            if (coversPoint(solids, x + sideX * PROBE_UNITS, z + sideZ * PROBE_UNITS)) continue;
            outwardX += sideX;
            outwardZ += sideZ;
            open = true;
        }
    }
    if (!open) return undefined;
    const length = Math.hypot(outwardX, outwardZ);
    return length === 0 ? UP : [outwardX / length, 0, outwardZ / length];
}

function shapeKey({owners, solids, hiddenUnder, bevelWidthUnits: reach}: BevelledTop, x: number, z: number): string {
    const owner = ownerAt(owners, x, z);
    if (owner === NO_OWNER || coversPoint(hiddenUnder, x, z)) return NO_CELL;
    if (!openWithin(solids, x, z, reach)) return [owner, FLAT].join(KEY_SEPARATOR);
    const openAcross = SIDES.map(side => !coversPoint(solids, x + side * reach, z));
    const openAlong = SIDES.map(side => !coversPoint(solids, x, z + side * reach));
    return openAcross.includes(true) !== openAlong.includes(true)
        ? [owner, BEVEL, ...openAcross, ...openAlong].join(KEY_SEPARATOR)
        : [owner, CORNER, x, z].join(KEY_SEPARATOR);
}

function firstCornerOf(corners: readonly Corner[], topUnits: number): number {
    const isLow = (corner: Corner): boolean => corner.point[1] < topUnits;
    const lowCount = corners.filter(isLow).length;
    if (lowCount === ONE_CORNER) return corners.findIndex(isLow);
    return lowCount === corners.length - ONE_CORNER ? corners.findIndex(corner => !isLow(corner)) : FIRST_CORNER;
}

export function addBevelledTop(top: BevelledTop): void {
    const {owners, solids, grid, topUnits, bevelDropUnits} = top;
    for (const {key, area: {minX, maxX, minZ, maxZ}} of mergedCells(grid, (x, z) => shapeKey(top, x, z))) {
        const parts = key.split(KEY_SEPARATOR), owner = owners[Number(parts[OWNER_PART])];
        const surface = parts[SHAPE_PART] === FLAT ? top.flat : top.bevel;
        const cornerAt = (x: number, z: number): Corner => {
            const outward = outwardAt(solids, x, z), texture = surface.textureAt(owner, x, z);
            return outward === undefined
                ? {point: [x, topUnits, z], normal: UP, texture}
                : {point: [x, topUnits - bevelDropUnits, z], normal: outward, texture};
        };
        const corners = [cornerAt(minX, minZ), cornerAt(minX, maxZ), cornerAt(maxX, maxZ), cornerAt(maxX, minZ)];
        const first = firstCornerOf(corners, topUnits);
        const [a, b, c, d] = [...corners.slice(first), ...corners.slice(FIRST_CORNER, first)];
        surface.builder.quad(surface.material, a, b, c, d);
    }
}

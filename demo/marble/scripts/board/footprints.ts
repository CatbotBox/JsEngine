export interface Footprint {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
}

export const NO_OWNER = -1;
const SAME_LINE_UNITS = 0.0005;
const HALF = 0.5;
const PROBE_SIDES = [-1, 0, 1] as const;

export function contains(footprint: Footprint, x: number, z: number): boolean {
    return x > footprint.minX && x < footprint.maxX && z > footprint.minZ && z < footprint.maxZ;
}

export function ownerAt(footprints: readonly Footprint[], x: number, z: number): number {
    for (let index = 0; index < footprints.length; index++) if (contains(footprints[index], x, z)) return index;
    return NO_OWNER;
}

export function coversPoint(footprints: readonly Footprint[], x: number, z: number): boolean {
    return ownerAt(footprints, x, z) !== NO_OWNER;
}

export function openWithin(footprints: readonly Footprint[], x: number, z: number, reachUnits: number): boolean {
    for (const sideX of PROBE_SIDES) {
        for (const sideZ of PROBE_SIDES) if (!coversPoint(footprints, x + sideX * reachUnits, z + sideZ * reachUnits)) return true;
    }
    return false;
}

function distinctLines(values: number[]): number[] {
    values.sort((a, b) => a - b);
    return values.filter((value, index) => index === 0 || value - values[index - 1] > SAME_LINE_UNITS);
}

export class CellGrid {
    public readonly xLines: readonly number[];
    public readonly zLines: readonly number[];

    public constructor(footprints: readonly Footprint[], insetUnits: number) {
        const xValues: number[] = [], zValues: number[] = [];
        for (const {minX, maxX, minZ, maxZ} of footprints) {
            xValues.push(minX - insetUnits, minX, minX + insetUnits, maxX - insetUnits, maxX, maxX + insetUnits);
            zValues.push(minZ - insetUnits, minZ, minZ + insetUnits, maxZ - insetUnits, maxZ, maxZ + insetUnits);
        }
        this.xLines = distinctLines(xValues);
        this.zLines = distinctLines(zValues);
    }

    public get columns(): number {
        return Math.max(0, this.xLines.length - 1);
    }

    public get rows(): number {
        return Math.max(0, this.zLines.length - 1);
    }

    public centreX(column: number): number {
        return (this.xLines[column] + this.xLines[column + 1]) * HALF;
    }

    public centreZ(row: number): number {
        return (this.zLines[row] + this.zLines[row + 1]) * HALF;
    }
}

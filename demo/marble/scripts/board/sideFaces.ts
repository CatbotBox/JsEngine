import {CellGrid, coversPoint, NO_OWNER, ownerAt} from "./footprints";
import type {Footprint} from "./footprints";
import type {Corner, Point, WorldMeshBuilder} from "./worldMeshBuilder";

export interface SideFaces {
    readonly owners: readonly Footprint[];
    readonly solids: readonly Footprint[];
    readonly grid: CellGrid;
    readonly topUnits: number;
    readonly bottomUnits: number;
    readonly material: string;
    readonly textureLengthUnits: number;
}

const PROBE_UNITS = 0.002;
const TEXTURE_TOP = 0.98;
const TEXTURE_BOTTOM = 0.02;
const FACINGS = [-1, 1] as const;

type OpenAt = (along: number) => boolean;

function openRuns(lines: readonly number[], isOpen: OpenAt): readonly (readonly [start: number, end: number])[] {
    const runs: [number, number][] = [];
    for (let i = 0; i + 1 < lines.length; i++) {
        if (!isOpen((lines[i] + lines[i + 1]) / 2)) continue;
        const last = runs.at(-1);
        if (last !== undefined && last[1] === lines[i]) last[1] = lines[i + 1];
        else runs.push([lines[i], lines[i + 1]]);
    }
    return runs;
}

export function addSides(builder: WorldMeshBuilder, faces: SideFaces): void {
    const {owners, solids, grid, topUnits, bottomUnits, material, textureLengthUnits} = faces;
    const facesOut = (insideX: number, insideZ: number, outsideX: number, outsideZ: number): boolean =>
        ownerAt(owners, insideX, insideZ) !== NO_OWNER && !coversPoint(solids, outsideX, outsideZ);
    const addFace = (normal: Point, start: readonly [number, number], end: readonly [number, number], startAlong: number, endAlong: number): void => {
        const corner = ([x, z]: readonly [number, number], y: number, along: number, v: number): Corner =>
            ({point: [x, y, z], normal, texture: [along / textureLengthUnits, v]});
        builder.quad(material,
            corner(start, bottomUnits, startAlong, TEXTURE_BOTTOM), corner(start, topUnits, startAlong, TEXTURE_TOP),
            corner(end, topUnits, endAlong, TEXTURE_TOP), corner(end, bottomUnits, endAlong, TEXTURE_BOTTOM));
    };
    for (const facing of FACINGS) {
        const inward = -facing * PROBE_UNITS, outward = facing * PROBE_UNITS;
        for (const x of grid.xLines) {
            for (const [start, end] of openRuns(grid.zLines, z => facesOut(x + inward, z, x + outward, z))) {
                const [from, to] = facing > 0 ? [start, end] : [end, start];
                addFace([facing, 0, 0], [x, from], [x, to], from, to);
            }
        }
        for (const z of grid.zLines) {
            for (const [start, end] of openRuns(grid.xLines, x => facesOut(x, z + inward, x, z + outward))) {
                const [from, to] = facing > 0 ? [end, start] : [start, end];
                addFace([0, 0, facing], [from, z], [to, z], from, to);
            }
        }
    }
}

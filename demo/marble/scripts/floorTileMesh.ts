import {Vec} from "@jsengine/engine/math";
import {Material, MeshBuilder, Mesh, packRgb} from "@jsengine/engine/rendering/3d";

type Corner = readonly [x: number, y: number, z: number];

export interface FloorPlacement {
    readonly topCentreXUnits: number;
    readonly topCentreZUnits: number;
    readonly halfWidthUnits: number;
    readonly halfDepthUnits: number;
    readonly halfHeightUnits: number;
}

interface TileSpan {
    readonly start: number;
    readonly end: number;
    readonly tile: number;
}

export const DARK_TILE_SHADE = 0.88;
const TILE_UNITS = 1;
const LIGHT_TILE_SHADE = 1;
const TILE_TONES = 2;
const LIGHT_TONE = 0;
const LOW = -1;
const HIGH = 1;
const TOP_SINK_UNITS = 0.004;
const SMALLEST_SLIVER_UNITS = 0.001;
const NO_UV = 0;
const EAST: Corner = [1, 0, 0];
const WEST: Corner = [-1, 0, 0];
const UP: Corner = [0, 1, 0];
const DOWN: Corner = [0, -1, 0];
const NORTH: Corner = [0, 0, 1];
const SOUTH: Corner = [0, 0, -1];

function tileSpans(centreUnits: number, halfUnits: number): readonly TileSpan[] {
    const startUnits = centreUnits - halfUnits, endUnits = centreUnits + halfUnits, spans: TileSpan[] = [];
    let start = LOW;
    for (let tile = Math.floor((startUnits + SMALLEST_SLIVER_UNITS) / TILE_UNITS); start < HIGH; tile++) {
        const tileEndUnits = (tile + 1) * TILE_UNITS;
        const end = tileEndUnits > endUnits - SMALLEST_SLIVER_UNITS ? HIGH : (tileEndUnits - centreUnits) / halfUnits;
        spans.push({start, end, tile});
        start = end;
    }
    return spans;
}

function tinted(name: string, shade: number): Material {
    return new Material(name, packRgb(shade, shade, shade));
}

function addQuad(builder: MeshBuilder, tone: number, normal: Corner, corners: readonly [Corner, Corner, Corner, Corner]): void {
    const first = builder.vertices.length;
    for (const [x, y, z] of corners) {
        builder.vertices.push(Vec.alloc3(x, y, z));
        builder.normals.push(Vec.alloc3(...normal));
        builder.uvs.push(Vec.alloc2(NO_UV, NO_UV));
        builder.vertexMaterial.push(tone);
    }
    builder.triangles.push(Vec.alloc3(first, first + 1, first + 2), Vec.alloc3(first, first + 2, first + 3));
}

export function floorTileMesh({topCentreXUnits, topCentreZUnits, halfWidthUnits, halfDepthUnits, halfHeightUnits}: FloorPlacement): Mesh {
    const builder = new MeshBuilder(), top = HIGH - TOP_SINK_UNITS / halfHeightUnits;
    builder.materials.push(tinted("lightTile", LIGHT_TILE_SHADE), tinted("darkTile", DARK_TILE_SHADE));
    const rows = tileSpans(topCentreZUnits, halfDepthUnits);
    for (const {start: west, end: east, tile: column} of tileSpans(topCentreXUnits, halfWidthUnits)) {
        for (const {start: south, end: north, tile: row} of rows) {
            const tone = Math.abs(column + row) % TILE_TONES;
            addQuad(builder, tone, UP, [[west, top, south], [west, top, north], [east, top, north], [east, top, south]]);
            if (west === LOW) addQuad(builder, tone, WEST, [[LOW, LOW, south], [LOW, LOW, north], [LOW, top, north], [LOW, top, south]]);
            if (east === HIGH) addQuad(builder, tone, EAST, [[HIGH, LOW, south], [HIGH, top, south], [HIGH, top, north], [HIGH, LOW, north]]);
            if (south === LOW) addQuad(builder, tone, SOUTH, [[west, LOW, LOW], [west, top, LOW], [east, top, LOW], [east, LOW, LOW]]);
            if (north === HIGH) addQuad(builder, tone, NORTH, [[west, LOW, HIGH], [east, LOW, HIGH], [east, top, HIGH], [west, top, HIGH]]);
        }
    }
    addQuad(builder, LIGHT_TONE, DOWN, [[LOW, LOW, LOW], [HIGH, LOW, LOW], [HIGH, LOW, HIGH], [LOW, LOW, HIGH]]);
    return new Mesh(builder);
}

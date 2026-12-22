import {describe, expect, test} from "@jsengine/engine/testing";
import {Vec} from "@jsengine/engine/math";
import type {Mesh} from "@jsengine/engine/rendering/3d";
import {floorTileMesh} from "./floorTileMesh";
import type {FloorPlacement} from "./floorTileMesh";

const HALF_HEIGHT_UNITS = 0.25;
const UPWARD = 1;
const TONES = 2;
const HALF_TILE_UNITS = 0.5;
const POSITION_DECIMALS = 4;
const VERTICES_PER_QUAD = 4;
const EDGE_TOLERANCE_UNITS = 0.0001;
const FULL_WIDTHS = 2;
const CUBE_TOP = 1;
const LOWEST_SUNKEN_TOP = 0.95;

interface TopTile {
    readonly westUnits: number;
    readonly eastUnits: number;
    readonly southUnits: number;
    readonly northUnits: number;
    readonly tone: number;
}

function floorAt(topCentreXUnits: number, topCentreZUnits: number, halfWidthUnits: number, halfDepthUnits: number): FloorPlacement {
    return {topCentreXUnits, topCentreZUnits, halfWidthUnits, halfDepthUnits, halfHeightUnits: HALF_HEIGHT_UNITS};
}

function topTilesOf(mesh: Mesh, floor: FloorPlacement): readonly TopTile[] {
    const tiles: TopTile[] = [];
    for (let first = 0; first < mesh.vertCount; first += VERTICES_PER_QUAD) {
        if (Vec.y(mesh.normals.at(first)) !== UPWARD) continue;
        const corners = Array.from({length: VERTICES_PER_QUAD}, (_, corner) => mesh.vertices.at(first + corner));
        const xUnits = corners.map(corner => floor.topCentreXUnits + Vec.x(corner) * floor.halfWidthUnits), zUnits = corners.map(corner => floor.topCentreZUnits + Vec.z(corner) * floor.halfDepthUnits);
        tiles.push({westUnits: Math.min(...xUnits), eastUnits: Math.max(...xUnits), southUnits: Math.min(...zUnits), northUnits: Math.max(...zUnits), tone: mesh.vertexMaterial[first]});
    }
    return tiles;
}

function areaOf(tiles: readonly TopTile[]): number {
    return tiles.reduce((sum, tile) => sum + (tile.eastUnits - tile.westUnits) * (tile.northUnits - tile.southUnits), 0);
}

function toneAt(tiles: readonly TopTile[], xUnits: number, zUnits: number): number | undefined {
    return tiles.find(tile => tile.westUnits <= xUnits && xUnits <= tile.eastUnits && tile.southUnits <= zUnits && zUnits <= tile.northUnits)?.tone;
}

describe("floorTileMesh", () => {
    test("cuts a floor of any size at whole world units and covers all of it", () => {
        const floor = floorAt(-3.15, -1.4, 1.05, 0.7), tiles = topTilesOf(floorTileMesh(floor), floor);
        expect(areaOf(tiles)).toBeCloseTo(FULL_WIDTHS * floor.halfWidthUnits * FULL_WIDTHS * floor.halfDepthUnits, POSITION_DECIMALS);
        const inner = tiles.map(tile => tile.eastUnits).filter(edge => edge < floor.topCentreXUnits + floor.halfWidthUnits - EDGE_TOLERANCE_UNITS);
        expect(inner.length > 0 && inner.every(edge => Math.abs(edge - Math.round(edge)) < EDGE_TOLERANCE_UNITS)).toBe(true);
    });

    test("alternates two tones that carry on across neighbouring floors", () => {
        const west = floorAt(-1.25, 0, 1.25, 1), east = floorAt(1, 0, 1, 1);
        const westTiles = topTilesOf(floorTileMesh(west), west), eastTiles = topTilesOf(floorTileMesh(east), east);
        const left = toneAt(westTiles, -HALF_TILE_UNITS, HALF_TILE_UNITS)!, right = toneAt(eastTiles, HALF_TILE_UNITS, HALF_TILE_UNITS)!;
        expect((left + 1) % TONES).toBe(right);
        expect(toneAt(eastTiles, HALF_TILE_UNITS, -HALF_TILE_UNITS)).toBe(left);
    });

    test("stays inside the cube it replaces, with its top just under the cube's", () => {
        const [xMin, yMin, zMin, xMax, yMax, zMax] = floorTileMesh(floorAt(0.3, 2, 2.2, 0.35)).bounds;
        expect([xMin, yMin, zMin, xMax, zMax]).toEqual([-1, -1, -1, 1, 1]);
        expect(yMax < CUBE_TOP && yMax > LOWEST_SUNKEN_TOP).toBe(true);
    });
});

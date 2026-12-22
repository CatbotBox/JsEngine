import {describe, expect, test} from "@jsengine/engine/testing";
import {Vec} from "@jsengine/engine/math";
import type {Mesh} from "@jsengine/engine/rendering/3d";
import {boardMeshesOf} from "./boardMeshes";
import type {BoardMeshes} from "./boardMeshes";
import {FloorKind} from "./boardPlan";
import type {BoardBox, FloorBox} from "./boardPlan";
import {TILED_FLOOR} from "./floorTexturing";
import type {HostPlacement} from "./worldMeshBuilder";

const IN_WORLD: HostPlacement = {offset: [0, 0, 0], scale: [1, 1, 1]};
const AREA_DECIMALS = 3;
const UPWARD = 0.5;
const HALF = 0.5;
const FLOOR_BOTTOM = -0.5;
const WALL_TOP = 0.8;
const WHOLE_FLOOR_AREA = 25;
const HOLED_FLOOR_AREA = 32;
const RAIL = {length: 4, width: 0.4, lengthPastCorner: 3.6};
const RAILS_AREA = RAIL.length * RAIL.width + RAIL.width * RAIL.lengthPastCorner;

function floorAt(minX: number, maxX: number, minZ: number, maxZ: number, kind: FloorKind = FloorKind.Plain): FloorBox {
    return {minX, maxX, minZ, maxZ, topUnits: 0, bottomUnits: FLOOR_BOTTOM, kind};
}

function wallAt(minX: number, maxX: number, minZ: number, maxZ: number): BoardBox {
    return {minX, maxX, minZ, maxZ, topUnits: WALL_TOP, bottomUnits: 0};
}

function boardOf(floors: readonly FloorBox[], walls: readonly BoardBox[] = [], host: HostPlacement = IN_WORLD): BoardMeshes {
    const hosts = new Map(floors.map(floor => [floor.kind, host]));
    return boardMeshesOf({floors, walls, ramps: [], otherGround: [], texturing: TILED_FLOOR}, {walls: host, floors: hosts}, []);
}

function footprintArea(mesh: Mesh, material: string): number {
    let area = 0;
    for (let index = 0; index < mesh.triangles.length; index++) {
        const corners = mesh.triangles.at(index);
        const [a, b, c] = [Vec.x(corners), Vec.y(corners), Vec.z(corners)].map(corner => mesh.vertices.at(corner));
        if (mesh.materials[mesh.vertexMaterial[Vec.x(corners)]].name !== material) continue;
        const doubled = (Vec.x(b) - Vec.x(a)) * (Vec.z(c) - Vec.z(a)) - (Vec.x(c) - Vec.x(a)) * (Vec.z(b) - Vec.z(a));
        area += Math.abs(doubled) * HALF;
    }
    return area;
}

function facesUp(mesh: Mesh): boolean {
    for (let index = 0; index < mesh.triangles.length; index++) {
        const corners = mesh.triangles.at(index);
        const [a, b, c] = [Vec.x(corners), Vec.y(corners), Vec.z(corners)].map(corner => mesh.vertices.at(corner));
        const upward = (Vec.z(b) - Vec.z(a)) * (Vec.x(c) - Vec.x(a)) - (Vec.x(b) - Vec.x(a)) * (Vec.z(c) - Vec.z(a));
        if (Vec.y(mesh.normals.at(Vec.x(corners))) > UPWARD && upward < 0) return false;
    }
    return true;
}

describe("boardMeshesOf", () => {
    test("floor and rim together cover exactly the floor's box", () => {
        const {walls, floors} = boardOf([floorAt(-3, 2, -1, 4)]), floor = floors.get(FloorKind.Plain)!;
        expect(footprintArea(floor, FloorKind.Plain) + footprintArea(walls, "Rim")).toBeCloseTo(WHOLE_FLOOR_AREA, AREA_DECIMALS);
        expect([walls.bounds[0], walls.bounds[2], walls.bounds[3], walls.bounds[5]].map(Math.fround)).toEqual([-3, -1, 2, 4]);
        expect(walls.bounds[1]).toBeCloseTo(FLOOR_BOTTOM, AREA_DECIMALS);
        expect(facesUp(floor) && facesUp(walls)).toBe(true);
    });

    test("floors side by side share no rim, whatever their kind", () => {
        const apart = boardOf([floorAt(0, 2, 0, 2)]);
        const joined = boardOf([floorAt(0, 2, 0, 2), floorAt(2, 4, 0, 2, FloorKind.Ice)]);
        const whole = boardOf([floorAt(0, 4, 0, 2)]);
        expect(footprintArea(joined.walls, "Rim")).toBeCloseTo(footprintArea(whole.walls, "Rim"), AREA_DECIMALS);
        expect(footprintArea(joined.walls, "Rim") < 2 * footprintArea(apart.walls, "Rim")).toBe(true);
    });

    test("a hole gets a rim around it", () => {
        const holed = boardOf([floorAt(0, 6, 0, 2), floorAt(0, 6, 4, 6), floorAt(0, 2, 2, 4), floorAt(4, 6, 2, 4)]);
        const whole = boardOf([floorAt(0, 6, 0, 6)]);
        const floor = footprintArea(holed.floors.get(FloorKind.Plain)!, FloorKind.Plain);
        const rim = footprintArea(holed.walls, "Rim");
        expect(floor + rim).toBeCloseTo(HOLED_FLOOR_AREA, AREA_DECIMALS);
        expect(rim > footprintArea(whole.walls, "Rim")).toBe(true);
    });

    test("walls that meet become one block that keeps their outline", () => {
        const rails = [wallAt(0, RAIL.length, 0, RAIL.width), wallAt(0, RAIL.width, RAIL.width, RAIL.length)];
        const {walls} = boardOf([floorAt(0, RAIL.length, 0, RAIL.length)], rails);
        expect(footprintArea(walls, "WallTop")).toBeCloseTo(RAILS_AREA, AREA_DECIMALS);
        expect(walls.bounds[4]).toBeCloseTo(WALL_TOP, AREA_DECIMALS);
        expect(facesUp(walls)).toBe(true);
    });

    test("the mesh is stored in the space of the box that carries it", () => {
        const host: HostPlacement = {offset: [1, -0.25, 1], scale: [2, 0.25, 4]};
        const {floors} = boardOf([floorAt(-1, 3, -3, 5)], [], host);
        const [minX, , minZ, maxX, , maxZ] = floors.get(FloorKind.Plain)!.bounds;
        expect(minX > -1 && maxX < 1 && minZ > -1 && maxZ < 1).toBe(true);
    });
});

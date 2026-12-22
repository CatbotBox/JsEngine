import type {Material, Mesh} from "@jsengine/engine/rendering/3d";
import {addBevelledTop} from "./bevelledTop";
import type {TopSurface} from "./bevelledTop";
import {CellGrid} from "./footprints";
import type {Footprint} from "./footprints";
import {addRamp} from "./rampFaces";
import type {RampBox} from "./rampFaces";
import {addSides} from "./sideFaces";
import type {FloorTexturing} from "./floorTexturing";
import {floorTextureAt} from "./floorTexturing";
import {WorldMeshBuilder} from "./worldMeshBuilder";
import type {HostPlacement, TexturePoint} from "./worldMeshBuilder";

export const FloorKind = {
    Plain: "Floor",
    Ice: "Ice",
    Sand: "Sand",
} as const;

export type FloorKind = typeof FloorKind[keyof typeof FloorKind];

export const FLOOR_KINDS: ReadonlySet<string> = new Set(Object.values(FloorKind));

export interface BoardBox extends Footprint {
    readonly topUnits: number;
    readonly bottomUnits: number;
}

export interface FloorBox extends BoardBox {
    readonly kind: FloorKind;
}

export interface BoardPlan {
    readonly walls: readonly BoardBox[];
    readonly floors: readonly FloorBox[];
    readonly ramps: readonly RampBox[];
    readonly otherGround: readonly BoardBox[];
    readonly texturing: FloorTexturing;
}

const WALL_BEVEL_UNITS = 0.055;
const RIM_WIDTH_UNITS = 0.09;
const RIM_DROP_UNITS = 0.03;
const WALL_TEXTURE_LENGTH_UNITS = 4;
const WALL_TEXTURE_WIDTH_UNITS = 0.4;
const RAMP_JOIN_UNITS = 0.06;
const SAME_HEIGHT_UNITS = 0.01;
const WALL_TOP = "WallTop";
const WALL_SIDE = "WallSide";
const RIM = "Rim";
const FLOOR_SIDE = "FloorSide";
const NO_TEXTURE: TexturePoint = [0, 0];

function sameHeight(a: number, b: number): boolean {
    return Math.abs(a - b) < SAME_HEIGHT_UNITS;
}

function heightGroups<Box extends BoardBox>(boxes: readonly Box[]): readonly (readonly Box[])[] {
    const groups: Box[][] = [];
    for (const box of boxes) {
        const group = groups.find(([first]) => sameHeight(first.topUnits, box.topUnits) && sameHeight(first.bottomUnits, box.bottomUnits));
        if (group === undefined) groups.push([box]);
        else group.push(box);
    }
    return groups;
}

function wallTextureAt(wall: Footprint, x: number, z: number): TexturePoint {
    const alongX = wall.maxX - wall.minX >= wall.maxZ - wall.minZ;
    return alongX
        ? [(x + wall.minZ) / WALL_TEXTURE_LENGTH_UNITS, (z - wall.minZ) / WALL_TEXTURE_WIDTH_UNITS]
        : [(z + wall.minX) / WALL_TEXTURE_LENGTH_UNITS, (x - wall.minX) / WALL_TEXTURE_WIDTH_UNITS];
}

function addWalls(builder: WorldMeshBuilder, plan: BoardPlan): void {
    const surface: TopSurface = {builder, material: WALL_TOP, textureAt: wallTextureAt};
    for (const walls of heightGroups(plan.walls)) {
        const {topUnits, bottomUnits} = walls[0];
        const taller = plan.walls.filter(wall => wall.topUnits > topUnits + SAME_HEIGHT_UNITS && wall.bottomUnits < topUnits);
        const solids = [...walls, ...taller], grid = new CellGrid(solids, WALL_BEVEL_UNITS);
        addBevelledTop({owners: walls, solids, hiddenUnder: [], grid, topUnits, bevelWidthUnits: WALL_BEVEL_UNITS, bevelDropUnits: WALL_BEVEL_UNITS, flat: surface, bevel: surface});
        addSides(builder, {owners: walls, solids, grid, topUnits: topUnits - WALL_BEVEL_UNITS, bottomUnits, material: WALL_SIDE, textureLengthUnits: WALL_TEXTURE_LENGTH_UNITS});
    }
}

function rampFootprints(ramps: readonly RampBox[]): readonly Footprint[] {
    return ramps.map(({footprint: {minX, maxX, minZ, maxZ}}) => ({minX, maxX, minZ: minZ - RAMP_JOIN_UNITS, maxZ: maxZ + RAMP_JOIN_UNITS}));
}

function addFloors(builders: ReadonlyMap<FloorKind, WorldMeshBuilder>, rims: WorldMeshBuilder, plan: BoardPlan): void {
    for (const level of heightGroups(plan.floors)) {
        const {topUnits, bottomUnits} = level[0], neighbours = plan.otherGround.filter(box => sameHeight(box.topUnits, topUnits));
        const solids = [...level, ...neighbours, ...rampFootprints(plan.ramps)], hiddenUnder = plan.walls.filter(wall => wall.bottomUnits <= topUnits + SAME_HEIGHT_UNITS && wall.topUnits > topUnits);
        const grid = new CellGrid([...solids, ...hiddenUnder], RIM_WIDTH_UNITS), bevel: TopSurface = {builder: rims, material: RIM, textureAt: () => NO_TEXTURE};
        for (const [kind, builder] of builders) {
            const owners = level.filter(floor => floor.kind === kind);
            if (owners.length === 0) continue;
            const flat: TopSurface = {builder, material: kind, textureAt: (_, x, z) => floorTextureAt(plan.texturing, x, z)};
            addBevelledTop({owners, solids, hiddenUnder, grid, topUnits, bevelWidthUnits: RIM_WIDTH_UNITS, bevelDropUnits: RIM_DROP_UNITS, flat, bevel});
            addSides(rims, {owners, solids, grid, topUnits: topUnits - RIM_DROP_UNITS, bottomUnits, material: FLOOR_SIDE, textureLengthUnits: WALL_TEXTURE_LENGTH_UNITS});
        }
    }
    const plain = builders.get(FloorKind.Plain);
    if (plain === undefined) return;
    for (const ramp of plan.ramps) addRamp({ramp, floor: plain, rims, texturing: plan.texturing, floorMaterial: FloorKind.Plain, rimMaterial: RIM, sideMaterial: FLOOR_SIDE, rimWidthUnits: RIM_WIDTH_UNITS, rimDropUnits: RIM_DROP_UNITS, sideTextureLengthUnits: WALL_TEXTURE_LENGTH_UNITS});
}

export interface BoardHosts {
    readonly walls: HostPlacement;
    readonly floors: ReadonlyMap<FloorKind, HostPlacement>;
}

export interface BoardMeshes {
    readonly walls: Mesh;
    readonly floors: ReadonlyMap<FloorKind, Mesh>;
}

export function boardMeshesOf(plan: BoardPlan, hosts: BoardHosts, materials: readonly Material[]): BoardMeshes {
    const walls = new WorldMeshBuilder(hosts.walls, materials), floors = new Map<FloorKind, WorldMeshBuilder>();
    for (const [kind, host] of hosts.floors) floors.set(kind, new WorldMeshBuilder(host, materials));
    addWalls(walls, plan);
    addFloors(floors, walls, plan);
    return {walls: walls.build(), floors: new Map([...floors].map(([kind, builder]) => [kind, builder.build()]))};
}

import {System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {asFloat32Array, MAT4_ELEMENT} from "@jsengine/engine/math";
import type {ReadonlyVec} from "@jsengine/engine/math";
import {BoxCollider} from "@jsengine/engine/physics";
import {activeRenderBackend, RenderingSystemGroup} from "@jsengine/engine/rendering";
import {RenderMesh} from "@jsengine/engine/rendering/3d";
import type {Material, Mesh} from "@jsengine/engine/rendering/3d";
import {LocalToWorld, TranslationSystemGroup} from "@jsengine/engine/translation";
import {Backdrop, PlainFloor, UNPAINTED_LEVEL_SET, Wall} from "../components";
import {ConveyorBelt, FloorSurface, Ramp, SurfaceKind, SwitchGate} from "../pieceComponents";
import {MarbleConfig} from "../../generated/config";
import {boardMeshesOf, FLOOR_KINDS, FloorKind} from "./boardMeshes";
import type {BoardBox, BoardHosts, FloorBox} from "./boardMeshes";
import {floorLightMap, lightMapped} from "./floorLightMap";
import {LIGHT_MAPPED_FLOOR, TILED_FLOOR} from "./floorTexturing";
import {placementOf} from "./worldMeshBuilder";
import type {HostPlacement} from "./worldMeshBuilder";

const PLAIN_BOX_BACKEND = "cells";
const LIGHT_MAP_BACKEND = "gpu";
const BOX_ROWS = {read: {localToWorld: LocalToWorld}};
const SURFACE_ROWS = {read: {localToWorld: LocalToWorld, surface: FloorSurface}};
const BACKDROP_ROWS = {read: {backdrop: Backdrop}};
const MESH_ROWS = {write: {mesh: RenderMesh}};
const WITH_ENTITIES = {includeEntity: true} as const;
const NO_MATERIALS: readonly Material[] = [];

interface PlacedBox extends BoardBox {
    readonly entity: Entity;
    readonly matrix: ReadonlyVec<16>;
}

function boxOf(entity: Entity, matrix: ReadonlyVec<16>): PlacedBox {
    const m = asFloat32Array(matrix).slice(), x = m[MAT4_ELEMENT.m03], y = m[MAT4_ELEMENT.m13], z = m[MAT4_ELEMENT.m23];
    const halfX = Math.hypot(m[MAT4_ELEMENT.m00], m[MAT4_ELEMENT.m02]), halfZ = Math.hypot(m[MAT4_ELEMENT.m20], m[MAT4_ELEMENT.m22]), halfY = Math.hypot(m[MAT4_ELEMENT.m01], m[MAT4_ELEMENT.m11], m[MAT4_ELEMENT.m21]);
    return {entity, matrix: m as unknown as ReadonlyVec<16>, minX: x - halfX, maxX: x + halfX, minZ: z - halfZ, maxZ: z + halfZ, topUnits: y + halfY, bottomUnits: y - halfY};
}

function withLightMap(materials: readonly Material[], walls: readonly BoardBox[]): readonly Material[] {
    const lightMap = floorLightMap(walls);
    return materials.map(material => FLOOR_KINDS.has(material.name) ? lightMapped(material, lightMap) : material);
}

export function boardMeshesShown(backend: string | undefined): boolean {
    return backend !== PLAIN_BOX_BACKEND;
}

export class BoardMeshSystem extends System {
    private readonly walls = this.createEntityQuery([Wall, BoxCollider, LocalToWorld, RenderMesh], [SwitchGate]);
    private readonly floors = this.createEntityQuery([PlainFloor, LocalToWorld, RenderMesh], [Ramp]);
    private readonly ramps = this.createEntityQuery([Ramp, LocalToWorld, RenderMesh]);
    private readonly surfaces = this.createEntityQuery([FloorSurface, LocalToWorld, RenderMesh]);
    private readonly belts = this.createEntityQuery([ConveyorBelt, LocalToWorld]);
    private readonly backdrops = this.createEntityQuery([Backdrop]);
    private readonly meshes = new Map<Entity, Mesh | undefined>();
    private levelSet = UNPAINTED_LEVEL_SET;
    private builtLevelSet = UNPAINTED_LEVEL_SET;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireAnyForUpdate(this.walls);
        this.requireAnyForUpdate(this.floors);
    }

    onUpdate(): void {
        if (!boardMeshesShown(activeRenderBackend(this.world))) return;
        this.backdrops.stream(BACKDROP_ROWS).consume(({backdrop}) => {
            this.levelSet = backdrop.paintedLevelSet;
        });
        const boardAdded = this.floors.stream(BOX_ROWS, {filterLastUpdated: this.lastUpdateStamp, structuralFilter: "additions"}).hasAny();
        if (!boardAdded && this.levelSet === this.builtLevelSet) return;
        this.builtLevelSet = this.levelSet;
        this.build();
    }

    private build(): void {
        const walls: PlacedBox[] = [], plain: PlacedBox[] = [], ramps: PlacedBox[] = [], belts: PlacedBox[] = [], floors: (FloorBox & PlacedBox)[] = [];
        this.walls.stream(BOX_ROWS, WITH_ENTITIES).consume(({entity, localToWorld}) => void walls.push(boxOf(entity, localToWorld.matrix)));
        this.floors.stream(BOX_ROWS, WITH_ENTITIES).consume(({entity, localToWorld}) => void plain.push(boxOf(entity, localToWorld.matrix)));
        this.ramps.stream(BOX_ROWS, WITH_ENTITIES).consume(({entity, localToWorld}) => void ramps.push(boxOf(entity, localToWorld.matrix)));
        this.belts.stream(BOX_ROWS, WITH_ENTITIES).consume(({entity, localToWorld}) => void belts.push(boxOf(entity, localToWorld.matrix)));
        this.surfaces.stream(SURFACE_ROWS, WITH_ENTITIES).consume(({entity, localToWorld, surface}) => {
            floors.push({...boxOf(entity, localToWorld.matrix), kind: surface.kind === SurfaceKind.Ice ? FloorKind.Ice : FloorKind.Sand});
        });
        for (const box of plain) floors.push({...box, kind: FloorKind.Plain});
        const wallHost = walls[0];
        if (wallHost === undefined || plain.length === 0) return;
        const hosts: BoardHosts & {floors: Map<FloorKind, HostPlacement>} = {walls: placementOf(wallHost.matrix), floors: new Map()}, floorHosts = new Map<FloorKind, Entity>();
        for (const floor of floors) {
            if (floorHosts.has(floor.kind)) continue;
            floorHosts.set(floor.kind, floor.entity);
            hosts.floors.set(floor.kind, placementOf(floor.matrix));
        }
        const materials = (this.world.resources.get(MarbleConfig).levelSets[this.levelSet]?.look?.boardMaterials?.materials ?? NO_MATERIALS) as readonly Material[];
        const plan = {walls, floors, ramps: ramps.map(({matrix, ...footprint}) => ({matrix, footprint})), otherGround: belts};
        const built = activeRenderBackend(this.world) === LIGHT_MAP_BACKEND
            ? boardMeshesOf({...plan, texturing: LIGHT_MAPPED_FLOOR}, hosts, withLightMap(materials, walls))
            : boardMeshesOf({...plan, texturing: TILED_FLOOR}, hosts, materials);
        this.meshes.clear();
        for (const {entity} of [...walls, ...floors, ...ramps]) this.meshes.set(entity, undefined);
        this.meshes.set(wallHost.entity, built.walls);
        for (const [kind, entity] of floorHosts) this.meshes.set(entity, built.floors.get(kind));
        for (const query of [this.walls, this.floors, this.ramps, this.surfaces]) {
            query.stream(MESH_ROWS, WITH_ENTITIES).consume(({entity, mesh}) => {
                mesh.mesh = this.meshes.get(entity);
            });
        }
    }
}

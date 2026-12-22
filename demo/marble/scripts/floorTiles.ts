import {System} from "@jsengine/engine/core";
import type {SystemCtor, World} from "@jsengine/engine/core";
import {asFloat32Array, MAT4_ELEMENT} from "@jsengine/engine/math";
import type {ReadonlyVec} from "@jsengine/engine/math";
import {activeRenderBackend, RenderingSystemGroup} from "@jsengine/engine/rendering";
import {RenderMesh} from "@jsengine/engine/rendering/3d";
import {LocalToWorld, TranslationSystemGroup} from "@jsengine/engine/translation";
import {PlainFloor} from "./components";
import {floorTileMesh} from "./floorTileMesh";

const UNTILED_BACKEND = "cells";
const FLOOR_ROWS = {read: {localToWorld: LocalToWorld}, write: {mesh: RenderMesh}};

interface FloorRow {
    readonly localToWorld: {readonly matrix: ReadonlyVec<16>};
    readonly mesh: RenderMesh;
}

export function floorTilesShown(world: World): boolean {
    return activeRenderBackend(world) !== UNTILED_BACKEND;
}

export class FloorTileSystem extends System {
    private readonly floors = this.createEntityQuery([PlainFloor, LocalToWorld, RenderMesh]);

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this.floors);
    }

    onUpdate(): void {
        if (!floorTilesShown(this.world)) return;
        this.floors.stream(FLOOR_ROWS, {filterLastUpdated: this.lastUpdateStamp, structuralFilter: "additions", filterBlackList: [RenderMesh]}).consume(this.layTiles);
    }

    private readonly layTiles = ({localToWorld, mesh}: FloorRow): void => {
        const m = asFloat32Array(localToWorld.matrix);
        mesh.mesh = floorTileMesh({
            topCentreXUnits: m[MAT4_ELEMENT.m03] + m[MAT4_ELEMENT.m01],
            topCentreZUnits: m[MAT4_ELEMENT.m23] + m[MAT4_ELEMENT.m21],
            halfWidthUnits: m[MAT4_ELEMENT.m00],
            halfDepthUnits: m[MAT4_ELEMENT.m22],
            halfHeightUnits: Math.hypot(m[MAT4_ELEMENT.m01], m[MAT4_ELEMENT.m11], m[MAT4_ELEMENT.m21]),
        });
    };
}

import type {EntityQuery} from "../../../core";
import {AABB_STRIDE} from "../../../datatypes/aabb";
import {MAT4_FLOATS} from "../../../math/mat4Layout";
import {LocalToWorld} from "../../../translation";
import {WorldSpaceRenderBounds} from "../../worldSpaceRenderBounds";
import type {FaceCulling} from "../faceCulling";
import type {Mesh} from "../mesh";
import type {Color} from "../../color";
import {RenderMesh} from "../renderMesh";
import {sameValues, withRoomFor} from "./drawnValues";

const FIRST_ROW = 0;
const COLUMN_START = 0;

export type DrawnMeshQuery = Pick<EntityQuery, "archetypes" | "enabledEntityCount">;

export class DrawnMeshes {
    private readonly _renderMeshToken = RenderMesh.type();
    private readonly _localToWorldToken = LocalToWorld.type();
    private readonly _boundsToken = WorldSpaceRenderBounds.type();
    private readonly _meshes: (Mesh | undefined)[] = [];
    private readonly _colors: Color[] = [];
    private readonly _faceCullings: FaceCulling[] = [];
    private _matrices = new Float32Array(0);
    private _bounds = new Float32Array(0);

    public constructor(private readonly query: DrawnMeshQuery) {
    }

    public get meshes(): readonly (Mesh | undefined)[] {
        return this._meshes;
    }

    public remember(): void {
        const total = this.query.enabledEntityCount();
        this._meshes.length = this._colors.length = this._faceCullings.length = total;
        this._matrices = withRoomFor(this._matrices, total * MAT4_FLOATS);
        this._bounds = withRoomFor(this._bounds, total * AABB_STRIDE);
        let firstRow = FIRST_ROW;
        for (const archetype of this.query.archetypes) {
            const count = archetype.enabledEntityCount, renderMeshes = archetype.getColumn(this._renderMeshToken)!;
            const bounds = archetype.getColumn(this._boundsToken)?.f32Data;
            this._matrices.set(archetype.getColumn(this._localToWorldToken)!.f32Data!.subarray(COLUMN_START, count * MAT4_FLOATS), firstRow * MAT4_FLOATS);
            if (bounds !== undefined) this._bounds.set(bounds.subarray(COLUMN_START, count * AABB_STRIDE), firstRow * AABB_STRIDE);
            for (let i = 0; i < count; i++) {
                const {mesh, color, faceCulling} = renderMeshes.get(i) as RenderMesh, row = firstRow + i;
                this._meshes[row] = mesh;
                this._colors[row] = color;
                this._faceCullings[row] = faceCulling;
            }
            firstRow += count;
        }
    }

    public drawSame(): boolean {
        const total = this._meshes.length;
        if (this.query.enabledEntityCount() !== total) return false;
        let firstRow = FIRST_ROW;
        for (const archetype of this.query.archetypes) {
            const count = archetype.enabledEntityCount, renderMeshes = archetype.getColumn(this._renderMeshToken)!;
            const bounds = archetype.getColumn(this._boundsToken)?.f32Data;
            if (!sameValues(archetype.getColumn(this._localToWorldToken)!.f32Data!, COLUMN_START, this._matrices, firstRow * MAT4_FLOATS, count * MAT4_FLOATS)) return false;
            if (bounds !== undefined && !sameValues(bounds, COLUMN_START, this._bounds, firstRow * AABB_STRIDE, count * AABB_STRIDE)) return false;
            for (let i = 0; i < count; i++) {
                const renderMesh = renderMeshes.get(i) as RenderMesh, row = firstRow + i;
                if (renderMesh.mesh !== this._meshes[row] || renderMesh.color !== this._colors[row] || renderMesh.faceCulling !== this._faceCullings[row]) return false;
            }
            firstRow += count;
        }
        return true;
    }
}

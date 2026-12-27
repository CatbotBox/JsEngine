import {DeepReadonly} from "../../../util/tokenUtils";
import type {MeshCrowd} from "../meshCrowd";
import {FaceCulling} from "../faceCulling";
import type {EntityQuery} from "../../../core";
import {LocalToWorld} from "../../../translation";
import {Mesh} from "../mesh";
import {asFloat32Array, fromFloat32Array, ReadonlyVec16, Vec16} from "../../../math/types/vec";
import {RenderMesh} from "../renderMesh";
import {WorldSpaceRenderBounds} from "../../worldSpaceRenderBounds";
import {ViewSpaceMesh} from "../viewSpaceMesh";
import type {SceneLights} from "../lighting/sceneLights";
import {VertexLighting} from "../lighting/vertexLighting";
import {selectLodLevel} from "../meshLodSelection";
import {ScreenProjectedBounds} from "../screenProjectedBounds";
import {TRACKED_LOD_LEVELS} from "../meshRenderStats";
import {MAT4_FLOATS} from "../../../math/mat4Layout";
import type {Color} from "../../color";
import type {WorkerFactory} from "../../../platform";
import {MeshRasterizer} from "./meshRasterizer";
import type {MeshRasterizerConfig} from "./meshRasterizer";
import type {RasterTarget} from "./rasterTarget";

const MAT3_FLOATS = 9;
const ONLY_ROW = 0;

export type StreamableQuery = Pick<EntityQuery, "stream">;

export interface MeshSceneQueries {
    readonly meshesWithoutBounds: StreamableQuery;
    readonly meshesWithBounds: StreamableQuery;
}

export interface MeshSceneFrame {
    readonly target: RasterTarget;
    readonly width: number;
    readonly height: number;
    readonly rasterPixelHeightPerWidth: number;
    readonly cameraMatrix: ReadonlyVec16;
    readonly fieldOfViewRadians: number | undefined;
    readonly rasterizerConfig: MeshRasterizerConfig;
    readonly lod: boolean;
    readonly lodTrianglesPerRasterPixel: number;
    readonly lodBias: number;
    readonly sceneLights: SceneLights | undefined;
    readonly crowd?: MeshCrowd;
}

export class MeshSceneDrawer {
    public trianglesDrawn = 0;
    public readonly lodLevelCounts = new Int32Array(TRACKED_LOD_LEVELS);

    private readonly _rasterizer: MeshRasterizer;
    private readonly _modelViewScratch = new Float32Array(MAT4_FLOATS);
    private readonly _normalMatrixScratch = new Float32Array(MAT3_FLOATS);
    private readonly _viewSpaceMesh = new ViewSpaceMesh();
    private readonly _vertexLighting = new VertexLighting();
    private readonly _projectedBounds = new ScreenProjectedBounds();

    public constructor(private readonly queries: MeshSceneQueries, workers: WorkerFactory | undefined) {
        this._rasterizer = new MeshRasterizer(workers);
    }

    public get rasterWorkers(): number {
        return this._rasterizer.activeWorkerCount;
    }

    public get lostWorkerPool(): boolean {
        return this._rasterizer.lostWorkerPool;
    }

    public resetStats(): void {
        this.trianglesDrawn = 0;
        this.lodLevelCounts.fill(0);
    }

    public draw(frame: MeshSceneFrame): void {
        const width = frame.width;
        const height = frame.height;
        const cellRatio = frame.rasterPixelHeightPerWidth;
        const invertedCameraMatrix = LocalToWorld.invertAffine(frame.cameraMatrix);
        const fieldOfViewRadians = frame.fieldOfViewRadians;
        const focalLength = fieldOfViewRadians !== undefined
            ? height / (Math.tan(fieldOfViewRadians / 2) * 2)
            : undefined;

        const rasterizer = this._rasterizer;
        rasterizer.beginFrame(frame.target, width, height, frame.rasterizerConfig);

        const sceneLights = frame.sceneLights;
        const lit = sceneLights !== undefined && sceneLights.hasAnyLight;
        if (lit) this._vertexLighting.beginFrame(sceneLights, invertedCameraMatrix);

        const lodEnabled = frame.lod;
        const projectedBounds = this._projectedBounds;
        projectedBounds.begin(invertedCameraMatrix, focalLength, cellRatio, width, height);

        this.queries.meshesWithoutBounds.stream({
            read: {renderMesh: RenderMesh, localToWorld: LocalToWorld},
        }).consume(({renderMesh, localToWorld}) => {
            const mesh = renderMesh.mesh;
            if (mesh === undefined) return;
            this.countDrawn(mesh, 0);
            this.drawMesh(mesh, renderMesh.color, renderMesh.faceCulling, asFloat32Array(localToWorld.matrix), ONLY_ROW, invertedCameraMatrix, focalLength, cellRatio, lit);
        });

        this.queries.meshesWithBounds.stream({
            read: {renderMesh: RenderMesh, localToWorld: LocalToWorld, bounds: WorldSpaceRenderBounds},
        }).consume(({renderMesh, localToWorld, bounds}) => {
            let mesh = renderMesh.mesh;
            if (mesh === undefined) return;
            if (!projectedBounds.project(bounds.xMin, bounds.yMin, bounds.zMin, bounds.xMax, bounds.yMax, bounds.zMax)) return;
            let level = 0;
            if (lodEnabled && mesh.lods.length > 1) {
                level = selectLodLevel(mesh.lods, projectedBounds.width, projectedBounds.height, frame.lodTrianglesPerRasterPixel, frame.lodBias);
                mesh = mesh.lods[level];
            }
            this.countDrawn(mesh, level);
            this.drawMesh(mesh, renderMesh.color, renderMesh.faceCulling, asFloat32Array(localToWorld.matrix), ONLY_ROW, invertedCameraMatrix, focalLength, cellRatio, lit);
        });

        frame.crowd?.visit(frame.cameraMatrix, (mesh, color, matrices, row) => {
            this.countDrawn(mesh, 0);
            this.drawMesh(mesh, color, FaceCulling.BackFaces, matrices, row, invertedCameraMatrix, focalLength, cellRatio, lit);
        });

        rasterizer.endFrame();
    }

    public dispose(): void {
        this._rasterizer.dispose();
    }

    private countDrawn(mesh: DeepReadonly<Mesh>, level: number): void {
        this.trianglesDrawn += mesh.triangleCount;
        if (level < this.lodLevelCounts.length) this.lodLevelCounts[level]++;
    }

    private drawMesh(
        mesh: DeepReadonly<Mesh>, color: Color, faceCulling: FaceCulling, matrices: Float32Array, row: number, invertedCameraMatrix: Vec16,
        focalLength: number | undefined, cellRatio: number, lit: boolean,
    ): void {
        const modelView = fromFloat32Array<16>(this._modelViewScratch);
        LocalToWorld.mulAt(asFloat32Array(invertedCameraMatrix), 0, matrices, row * MAT4_FLOATS, this._modelViewScratch, 0);
        const normalMatrix = lit ? LocalToWorld.normalMatrix3(modelView, this._normalMatrixScratch) : null;
        const viewMesh = this._viewSpaceMesh.transformFrom(mesh, this._modelViewScratch, normalMatrix);
        const shading = lit ? this._vertexLighting.shade(viewMesh, color) : null;
        this._rasterizer.addViewSpaceMesh(mesh, viewMesh, focalLength, cellRatio, color, shading, faceCulling);
    }
}

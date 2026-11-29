import {crossingClipFeature, sidePlaneEdge} from "./contactFeatures";

export class ClipPolygon {
    public count = 0;
    public readonly x: Float64Array;
    public readonly y: Float64Array;
    public readonly z: Float64Array;
    public readonly vertexFeature: Int32Array;
    public readonly edgeFeature: Int32Array;
    private readonly side: Float64Array;

    public constructor(capacity: number) {
        this.x = new Float64Array(capacity);
        this.y = new Float64Array(capacity);
        this.z = new Float64Array(capacity);
        this.vertexFeature = new Int32Array(capacity);
        this.edgeFeature = new Int32Array(capacity);
        this.side = new Float64Array(capacity);
    }

    public clear(): void {
        this.count = 0;
    }

    public add(x: number, y: number, z: number, vertexFeature: number, edgeFeature: number): void {
        const k = this.count++;
        this.x[k] = x;
        this.y[k] = y;
        this.z[k] = z;
        this.vertexFeature[k] = vertexFeature;
        this.edgeFeature[k] = edgeFeature;
    }

    public clipInto(out: ClipPolygon, nx: number, ny: number, nz: number, planeOffset: number, plane: number): void {
        const count = this.count, x = this.x, y = this.y, z = this.z, side = this.side, edges = this.edgeFeature;
        out.clear();
        for (let k = 0; k < count; k++) side[k] = x[k] * nx + y[k] * ny + z[k] * nz - planeOffset;
        for (let k = 0; k < count; k++) {
            const next = k + 1 === count ? 0 : k + 1;
            const from = side[k], to = side[next];
            const fromInside = from <= 0, toInside = to <= 0;
            if (fromInside) out.add(x[k], y[k], z[k], this.vertexFeature[k], edges[k]);
            if (fromInside === toInside) continue;
            const t = from / (from - to);
            out.add(x[k] + t * (x[next] - x[k]), y[k] + t * (y[next] - y[k]), z[k] + t * (z[next] - z[k]),
                crossingClipFeature(edges[k], plane), fromInside ? sidePlaneEdge(plane) : edges[k]);
        }
    }
}

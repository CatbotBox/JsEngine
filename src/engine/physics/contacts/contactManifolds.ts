import {grownFloat64, grownInt32} from "../../datatypes/grownArrays";

export const MAX_MANIFOLD_POINTS = 4;
export const MAX_MANIFOLD_POINT_PAIRS = MAX_MANIFOLD_POINTS * MAX_MANIFOLD_POINTS;
export const NO_MANIFOLD = -1;

const INITIAL_MANIFOLD_CAPACITY = 64;
const GROWTH_FACTOR = 2;

export class ContactManifolds {
    public count = 0;
    public normalX: Float64Array = new Float64Array(INITIAL_MANIFOLD_CAPACITY);
    public normalY: Float64Array = new Float64Array(INITIAL_MANIFOLD_CAPACITY);
    public normalZ: Float64Array = new Float64Array(INITIAL_MANIFOLD_CAPACITY);
    public firstPoint: Int32Array = new Int32Array(INITIAL_MANIFOLD_CAPACITY);
    public pointCount: Int32Array = new Int32Array(INITIAL_MANIFOLD_CAPACITY);
    public pointTotal = 0;
    public pointX: Float64Array = new Float64Array(INITIAL_MANIFOLD_CAPACITY * MAX_MANIFOLD_POINTS);
    public pointY: Float64Array = new Float64Array(INITIAL_MANIFOLD_CAPACITY * MAX_MANIFOLD_POINTS);
    public pointZ: Float64Array = new Float64Array(INITIAL_MANIFOLD_CAPACITY * MAX_MANIFOLD_POINTS);
    public depth: Float64Array = new Float64Array(INITIAL_MANIFOLD_CAPACITY * MAX_MANIFOLD_POINTS);
    public feature: Int32Array = new Int32Array(INITIAL_MANIFOLD_CAPACITY * MAX_MANIFOLD_POINTS);

    public clear(): void {
        this.count = 0;
        this.pointTotal = 0;
    }

    public openManifold(normalX: number, normalY: number, normalZ: number): number {
        const manifold = this.count;
        if (manifold === this.normalX.length) this.growManifolds();
        this.normalX[manifold] = normalX;
        this.normalY[manifold] = normalY;
        this.normalZ[manifold] = normalZ;
        this.firstPoint[manifold] = this.pointTotal;
        this.pointCount[manifold] = 0;
        this.count = manifold + 1;
        return manifold;
    }

    public dropNewest(): void {
        this.pointTotal = this.firstPoint[--this.count];
    }

    public addPoint(x: number, y: number, z: number, depth: number, feature: number): void {
        const point = this.pointTotal;
        if (point === this.depth.length) this.growPoints();
        this.pointX[point] = x;
        this.pointY[point] = y;
        this.pointZ[point] = z;
        this.depth[point] = depth;
        this.feature[point] = feature;
        this.pointTotal = point + 1;
        this.pointCount[this.count - 1]++;
    }

    private growManifolds(): void {
        const capacity = this.normalX.length * GROWTH_FACTOR;
        this.normalX = grownFloat64(this.normalX, capacity);
        this.normalY = grownFloat64(this.normalY, capacity);
        this.normalZ = grownFloat64(this.normalZ, capacity);
        this.firstPoint = grownInt32(this.firstPoint, capacity);
        this.pointCount = grownInt32(this.pointCount, capacity);
    }

    private growPoints(): void {
        const capacity = this.depth.length * GROWTH_FACTOR;
        this.pointX = grownFloat64(this.pointX, capacity);
        this.pointY = grownFloat64(this.pointY, capacity);
        this.pointZ = grownFloat64(this.pointZ, capacity);
        this.depth = grownFloat64(this.depth, capacity);
        this.feature = grownInt32(this.feature, capacity);
    }
}

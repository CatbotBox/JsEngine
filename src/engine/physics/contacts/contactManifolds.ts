export const MAX_MANIFOLD_POINTS = 4;
export const MAX_MANIFOLD_POINT_PAIRS = MAX_MANIFOLD_POINTS * MAX_MANIFOLD_POINTS;
export const NO_MANIFOLD = -1;

const INITIAL_MANIFOLD_CAPACITY = 64;
const GROWTH_FACTOR = 2;

function grownFloats(from: Float64Array, length: number): Float64Array {
    const grown = new Float64Array(length);
    grown.set(from);
    return grown;
}

function grownInts(from: Int32Array, length: number): Int32Array {
    const grown = new Int32Array(length);
    grown.set(from);
    return grown;
}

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
        this.normalX = grownFloats(this.normalX, capacity);
        this.normalY = grownFloats(this.normalY, capacity);
        this.normalZ = grownFloats(this.normalZ, capacity);
        this.firstPoint = grownInts(this.firstPoint, capacity);
        this.pointCount = grownInts(this.pointCount, capacity);
    }

    private growPoints(): void {
        const capacity = this.depth.length * GROWTH_FACTOR;
        this.pointX = grownFloats(this.pointX, capacity);
        this.pointY = grownFloats(this.pointY, capacity);
        this.pointZ = grownFloats(this.pointZ, capacity);
        this.depth = grownFloats(this.depth, capacity);
        this.feature = grownInts(this.feature, capacity);
    }
}

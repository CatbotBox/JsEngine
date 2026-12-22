import {Prop} from "./prop";
import {marchProp} from "./propMarch";

const AXES = 3;
const BOUND_VALUES = 6;
const LEAF_PROPS = 2;
const STACK_SIZE = 64;
const NO_CHILD = -1;
const MISS = Infinity;
const TINY = 1e-12;

enum RayGoal {
    NearestHit,
    AnyShadow,
}

export class PropTree {
    public hitProp: Prop | null = null;
    private readonly bounds: number[] = [];
    private readonly leftChild: number[] = [];
    private readonly rightChild: number[] = [];
    private readonly leafProps: (readonly Prop[])[] = [];
    private readonly stack = new Int32Array(STACK_SIZE);

    public constructor(props: readonly Prop[]) {
        this.addNode([...props]);
    }

    public nearest(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, limit: number): number {
        this.hitProp = null;
        return this.walk(ox, oy, oz, dx, dy, dz, limit, RayGoal.NearestHit);
    }

    public isBlocked(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, limit: number): boolean {
        return this.walk(ox, oy, oz, dx, dy, dz, limit, RayGoal.AnyShadow) < limit;
    }

    private walk(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, limit: number, goal: RayGoal): number {
        const inverseX = 1 / (dx || TINY), inverseY = 1 / (dy || TINY), inverseZ = 1 / (dz || TINY);
        const stack = this.stack, isShadowRay = goal === RayGoal.AnyShadow;
        let depth = 0, closest = limit;
        stack[depth++] = 0;
        while (depth > 0) {
            const node = stack[--depth];
            if (this.entry(node, ox, oy, oz, inverseX, inverseY, inverseZ) >= closest) continue;
            const left = this.leftChild[node];
            if (left !== NO_CHILD) {
                const right = this.rightChild[node];
                const leftEntry = this.entry(left, ox, oy, oz, inverseX, inverseY, inverseZ);
                const rightEntry = this.entry(right, ox, oy, oz, inverseX, inverseY, inverseZ);
                const isLeftFirst = leftEntry < rightEntry;
                if ((isLeftFirst ? rightEntry : leftEntry) < closest) stack[depth++] = isLeftFirst ? right : left;
                if ((isLeftFirst ? leftEntry : rightEntry) < closest) stack[depth++] = isLeftFirst ? left : right;
                continue;
            }
            for (const prop of this.leafProps[node]) {
                if (isShadowRay && !prop.castsShadow) continue;
                const distance = marchProp(prop, ox, oy, oz, dx, dy, dz, closest);
                if (distance >= closest) continue;
                if (isShadowRay) return distance;
                closest = distance;
                this.hitProp = prop;
            }
        }
        return closest;
    }

    private entry(node: number, ox: number, oy: number, oz: number, inverseX: number, inverseY: number, inverseZ: number): number {
        const bounds = this.bounds, base = node * BOUND_VALUES;
        const x0 = (bounds[base] - ox) * inverseX, x1 = (bounds[base + 3] - ox) * inverseX;
        const y0 = (bounds[base + 1] - oy) * inverseY, y1 = (bounds[base + 4] - oy) * inverseY;
        const z0 = (bounds[base + 2] - oz) * inverseZ, z1 = (bounds[base + 5] - oz) * inverseZ;
        const near = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0);
        const far = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1));
        return near <= far ? near : MISS;
    }

    private addNode(props: Prop[]): number {
        const node = this.leftChild.length;
        const low = [0, 1, 2].map(axis => props.reduce((least, prop) => Math.min(least, prop.low[axis]), Infinity));
        const high = [0, 1, 2].map(axis => props.reduce((most, prop) => Math.max(most, prop.high[axis]), -Infinity));
        this.bounds.push(...low, ...high);
        this.leftChild.push(NO_CHILD);
        this.rightChild.push(NO_CHILD);
        this.leafProps.push(props);
        if (props.length <= LEAF_PROPS) return node;
        const centerSpans = Array.from({length: AXES}, (_, axis) => {
            const centers = props.map(prop => prop.low[axis] + prop.high[axis]);
            return centers.reduce((most, center) => Math.max(most, center), -Infinity) - centers.reduce((least, center) => Math.min(least, center), Infinity);
        });
        const splitAxis = centerSpans.indexOf(Math.max(...centerSpans));
        props.sort((a, b) => a.low[splitAxis] + a.high[splitAxis] - b.low[splitAxis] - b.high[splitAxis]);
        const half = props.length >> 1;
        this.leftChild[node] = this.addNode(props.slice(0, half));
        this.rightChild[node] = this.addNode(props.slice(half));
        return node;
    }
}

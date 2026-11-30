import type {ColliderSet} from "./colliderSet";
import {between, randomUnitVectorInto} from "./random";
import type {Random} from "./random";
import {TICK_SECONDS, uniformQueryPoints} from "./scenes";
import type {QueryPoints, Scene} from "./scenes";

const AXES = 3, X = 0, Y = 1, Z = 2;

export class MoverList {
    public readonly items: number[] = [];
    public readonly velocities: number[] = [];
    private readonly direction = new Float64Array(AXES);

    public add(random: Random, item: number, minSpeed: number, maxSpeed: number): void {
        const speed = between(random, minSpeed, maxSpeed), direction = randomUnitVectorInto(random, this.direction);
        this.items.push(item);
        this.velocities.push(direction[X] * speed, direction[Y] * speed, direction[Z] * speed);
    }
}

function bounced(position: number, velocities: Float64Array, v: number, half: number): number {
    if (position < -half) {
        velocities[v] = Math.abs(velocities[v]);
        return -half;
    }
    if (position > half) {
        velocities[v] = -Math.abs(velocities[v]);
        return half;
    }
    return position;
}

export class BouncingScene implements Scene {
    public readonly swarmQueriesOrNull = null;
    public readonly queries: QueryPoints;
    private readonly movers: Int32Array;
    private readonly velocities: Float64Array;
    private readonly positions: Float64Array;

    public constructor(public readonly set: ColliderSet, movers: MoverList, private readonly halfWorld: number, random: Random) {
        this.movers = Int32Array.from(movers.items);
        this.velocities = Float64Array.from(movers.velocities);
        this.positions = new Float64Array(this.movers.length * AXES);
        for (let m = 0; m < this.movers.length; m++) {
            const item = this.movers[m], p = m * AXES;
            this.positions[p + X] = set.x[item];
            this.positions[p + Y] = set.y[item];
            this.positions[p + Z] = set.z[item];
        }
        this.queries = uniformQueryPoints(random, halfWorld, halfWorld, halfWorld);
    }

    public step(): void {
        const positions = this.positions, velocities = this.velocities, half = this.halfWorld;
        for (let m = 0; m < this.movers.length; m++) {
            const p = m * AXES;
            for (let axis = 0; axis < AXES; axis++) {
                positions[p + axis] = bounced(positions[p + axis] + velocities[p + axis] * TICK_SECONDS, velocities, p + axis, half);
            }
            this.set.moveTo(this.movers[m], positions[p + X], positions[p + Y], positions[p + Z]);
        }
    }
}

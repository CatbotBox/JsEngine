import {NO_GHOST_OWNER} from "./ghostOwner";
import type {GhostMarks} from "./ghostMarks";
import {relevancyExitRadiusOf} from "./ghostRelevancy";
import type {ViewpointPosition} from "./ghostRelevancy";
import type {ServerGhost} from "./serverGhost";

const ROUNDING_MARGIN = 1.01;
const NO_INDEX = -1;
const NO_GHOSTS = 0;
const FEWEST_BUCKETS = 256;
const LAST_BUCKET_OFFSET = 1;
const BUCKETS_PER_GHOST = 2;
const GROWTH_FACTOR = 2;
const NEIGHBOURS: readonly number[] = [-1, 0, 1];
const COLUMN_HASH_FACTOR = 73856093;
const ROW_HASH_FACTOR = 19349663;
const LAYER_HASH_FACTOR = 83492791;
const HASH_MIX_FACTOR = 73244475;
const FIRST_HASH_MIX_SHIFT = 16;
const LAST_HASH_MIX_SHIFT = 15;

export class GhostGrid {
    private cellUnits = Number.POSITIVE_INFINITY;
    private firstInBucket = new Int32Array(FEWEST_BUCKETS);
    private nextInBucket = new Int32Array(NO_GHOSTS);
    private nextOfOwner = new Int32Array(NO_GHOSTS);
    private readonly firstOfOwner = new Map<number, number>();
    private readonly everywhere: number[] = [];

    public fill(ghosts: readonly ServerGhost[], radiusUnits: number, snapshot: number): void {
        this.cellUnits = relevancyExitRadiusOf(radiusUnits) * ROUNDING_MARGIN;
        this.reserve(ghosts.length);
        this.firstInBucket.fill(NO_INDEX);
        this.firstOfOwner.clear();
        this.everywhere.length = NO_GHOSTS;
        for (let index = 0; index < ghosts.length; index++) {
            const ghost = ghosts[index];
            if (ghost.ownerId !== NO_GHOST_OWNER) {
                this.nextOfOwner[index] = this.firstOfOwner.get(ghost.ownerId) ?? NO_INDEX;
                this.firstOfOwner.set(ghost.ownerId, index);
            }
            if (ghost.alwaysRelevant || !ghost.isPlacedIn(snapshot)) {
                this.everywhere.push(index);
                continue;
            }
            const bucket = this.bucketOf(this.cellAlong(ghost.x), this.cellAlong(ghost.y), this.cellAlong(ghost.z));
            this.nextInBucket[index] = this.firstInBucket[bucket];
            this.firstInBucket[bucket] = index;
        }
    }

    public markPossiblyRelevant(viewpoint: ViewpointPosition, connectionId: number, marks: GhostMarks): void {
        const column = this.cellAlong(viewpoint.x), row = this.cellAlong(viewpoint.y), layer = this.cellAlong(viewpoint.z), everywhere = this.everywhere;
        for (const x of NEIGHBOURS) {
            for (const y of NEIGHBOURS) {
                for (const z of NEIGHBOURS) this.markList(this.firstInBucket[this.bucketOf(column + x, row + y, layer + z)], this.nextInBucket, marks);
            }
        }
        this.markList(this.firstOfOwner.get(connectionId) ?? NO_INDEX, this.nextOfOwner, marks);
        for (let i = 0; i < everywhere.length; i++) marks.mark(everywhere[i]);
    }

    private markList(first: number, next: Int32Array, marks: GhostMarks): void {
        for (let index = first; index !== NO_INDEX; index = next[index]) marks.mark(index);
    }

    private cellAlong(units: number): number {
        return Math.floor(units / this.cellUnits);
    }

    private bucketOf(column: number, row: number, layer: number): number {
        const placeHash = Math.imul(column, COLUMN_HASH_FACTOR) + Math.imul(row, ROW_HASH_FACTOR) + Math.imul(layer, LAYER_HASH_FACTOR);
        const hash = Math.imul(placeHash ^ placeHash >>> FIRST_HASH_MIX_SHIFT, HASH_MIX_FACTOR);
        return (hash ^ hash >>> LAST_HASH_MIX_SHIFT) & this.firstInBucket.length - LAST_BUCKET_OFFSET;
    }

    private reserve(ghostCount: number): void {
        let buckets = this.firstInBucket.length;
        while (buckets < ghostCount * BUCKETS_PER_GHOST) buckets *= GROWTH_FACTOR;
        if (buckets !== this.firstInBucket.length) this.firstInBucket = new Int32Array(buckets);
        if (ghostCount <= this.nextInBucket.length) return;
        this.nextInBucket = new Int32Array(ghostCount * GROWTH_FACTOR);
        this.nextOfOwner = new Int32Array(ghostCount * GROWTH_FACTOR);
    }
}

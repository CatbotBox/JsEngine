import {BeforeTranslationSystemGroup, Resource, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {PredictedSimulationGroup} from "@jsengine/engine/network";
import {AABBCollider} from "@jsengine/engine/physics";
import {LocalPosition} from "@jsengine/engine/translation";
import {StaticBlock} from "./components";

export const NO_BLOCK = -1;

const BLOCK_FLOATS = 4;
const MIN_X = 0;
const MIN_Y = 1;
const MAX_X = 2;
const MAX_Y = 3;
const INITIAL_BLOCK_CAPACITY = 16;
const CAPACITY_GROWTH_FACTOR = 2;
const SEGMENT_START = 0;
const SEGMENT_END = 1;
const NEVER = Number.POSITIVE_INFINITY;
const NEVER_INSIDE = Number.NEGATIVE_INFINITY;
const STILL = 0;
const LAYOUT_KEY_WEIGHT_OFFSET = 1;
const BLOCK_ROWS = {read: {position: LocalPosition, collider: AABBCollider}};

export class ArenaBlocks extends Resource {
    private _bounds = new Float64Array(INITIAL_BLOCK_CAPACITY * BLOCK_FLOATS);
    private _count = 0;

    public get count(): number {
        return this._count;
    }

    public clear(): void {
        this._count = 0;
    }

    public add(centerX: number, centerY: number, halfX: number, halfY: number): void {
        let at = this._count * BLOCK_FLOATS;
        if (at + BLOCK_FLOATS > this._bounds.length) {
            const grown = new Float64Array(this._bounds.length * CAPACITY_GROWTH_FACTOR);
            grown.set(this._bounds);
            this._bounds = grown;
        }
        const bounds = this._bounds, minX = centerX - halfX, minY = centerY - halfY, maxX = centerX + halfX, maxY = centerY + halfY;
        for (; at > 0 && isAfter(bounds, at - BLOCK_FLOATS, minX, minY, maxX, maxY); at -= BLOCK_FLOATS) bounds.copyWithin(at, at - BLOCK_FLOATS, at);
        bounds[at + MIN_X] = minX;
        bounds[at + MIN_Y] = minY;
        bounds[at + MAX_X] = maxX;
        bounds[at + MAX_Y] = maxY;
        this._count++;
    }

    public layoutKey(): number {
        let key = this._count;
        for (let at = 0; at < this._count * BLOCK_FLOATS; at++) key += this._bounds[at] * (at + LAYOUT_KEY_WEIGHT_OFFSET);
        return key;
    }

    public minXAt(block: number): number {
        return this._bounds[block * BLOCK_FLOATS + MIN_X];
    }

    public minYAt(block: number): number {
        return this._bounds[block * BLOCK_FLOATS + MIN_Y];
    }

    public maxXAt(block: number): number {
        return this._bounds[block * BLOCK_FLOATS + MAX_X];
    }

    public maxYAt(block: number): number {
        return this._bounds[block * BLOCK_FLOATS + MAX_Y];
    }

    public blockOverlapping(centerX: number, centerY: number, halfX: number, halfY: number): number {
        const bounds = this._bounds;
        for (let block = 0; block < this._count; block++) {
            const at = block * BLOCK_FLOATS;
            if (centerX + halfX <= bounds[at + MIN_X] || centerX - halfX >= bounds[at + MAX_X]) continue;
            if (centerY + halfY <= bounds[at + MIN_Y] || centerY - halfY >= bounds[at + MAX_Y]) continue;
            return block;
        }
        return NO_BLOCK;
    }

    public isSegmentClear(fromX: number, fromY: number, toX: number, toY: number, marginUnits: number): boolean {
        const bounds = this._bounds, dx = toX - fromX, dy = toY - fromY;
        for (let block = 0; block < this._count; block++) {
            const at = block * BLOCK_FLOATS;
            const minX = bounds[at + MIN_X] - marginUnits, maxX = bounds[at + MAX_X] + marginUnits;
            const minY = bounds[at + MIN_Y] - marginUnits, maxY = bounds[at + MAX_Y] + marginUnits;
            const enter = Math.max(slabEnterOf(fromX, dx, minX, maxX), slabEnterOf(fromY, dy, minY, maxY));
            const exit = Math.min(slabExitOf(fromX, dx, minX, maxX), slabExitOf(fromY, dy, minY, maxY));
            if (enter < exit) return false;
        }
        return true;
    }
}

function isAfter(bounds: Float64Array, at: number, minX: number, minY: number, maxX: number, maxY: number): boolean {
    const difference = bounds[at + MIN_X] - minX || bounds[at + MIN_Y] - minY || bounds[at + MAX_X] - maxX || bounds[at + MAX_Y] - maxY;
    return difference > 0;
}

function isBetween(value: number, min: number, max: number): boolean {
    return value > min && value < max;
}

function slabEnterOf(from: number, delta: number, min: number, max: number): number {
    if (delta === STILL) return isBetween(from, min, max) ? SEGMENT_START : NEVER;
    return Math.max(SEGMENT_START, Math.min((min - from) / delta, (max - from) / delta));
}

function slabExitOf(from: number, delta: number, min: number, max: number): number {
    if (delta === STILL) return isBetween(from, min, max) ? SEGMENT_END : NEVER_INSIDE;
    return Math.min(SEGMENT_END, Math.max((min - from) / delta, (max - from) / delta));
}

export class ArenaBlocksSystem extends System {
    private _blocks = this.createEntityQuery([StaticBlock, LocalPosition, AABBCollider]);
    private _arena!: ArenaBlocks;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected onCreate(): void {
        this._arena = this.world.resources.getOrCreate(ArenaBlocks);
    }

    onUpdate(): void {
        const arena = this._arena;
        arena.clear();
        this._blocks.stream(BLOCK_ROWS).consume(({position, collider}) => arena.add(position.x, position.y, collider.halfExtentX, collider.halfExtentY));
    }
}

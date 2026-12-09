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
        const at = this._count * BLOCK_FLOATS;
        if (at + BLOCK_FLOATS > this._bounds.length) {
            const grown = new Float64Array(this._bounds.length * CAPACITY_GROWTH_FACTOR);
            grown.set(this._bounds);
            this._bounds = grown;
        }
        this._bounds[at + MIN_X] = centerX - halfX;
        this._bounds[at + MIN_Y] = centerY - halfY;
        this._bounds[at + MAX_X] = centerX + halfX;
        this._bounds[at + MAX_Y] = centerY + halfY;
        this._count++;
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

import type {Entity} from "@jsengine/engine/core";

export const UNSEEN_VALUE = -1;

const NOT_LOGGED = -1;
const UNMARKED = 0;
const MARKED = 1;

export class SightingLog {
    public readonly xs: number[] = [];
    public readonly ys: number[] = [];
    public readonly values: number[] = [];
    private readonly _indexOf = new Map<Entity, number>();
    private readonly _entities: Entity[] = [];
    private readonly _marks: number[] = [];
    private readonly _seenSweeps: number[] = [];
    private _sweep = 0;

    public get count(): number {
        return this._entities.length;
    }

    public beginSweep(): void {
        this._sweep++;
    }

    public sight(entity: Entity, x: number, y: number, value: number): number {
        let index = this._indexOf.get(entity) ?? NOT_LOGGED;
        if (index === NOT_LOGGED) {
            index = this._entities.length;
            this._indexOf.set(entity, index);
            this._entities.push(entity);
            this.xs.push(x);
            this.ys.push(y);
            this.values.push(UNSEEN_VALUE);
            this._marks.push(UNMARKED);
            this._seenSweeps.push(this._sweep);
        }
        const previous = this.values[index];
        this.xs[index] = x;
        this.ys[index] = y;
        this.values[index] = value;
        this._seenSweeps[index] = this._sweep;
        return previous;
    }

    public isMarked(entity: Entity): boolean {
        return this._marks[this._indexOf.get(entity) ?? NOT_LOGGED] === MARKED;
    }

    public mark(entity: Entity): void {
        const index = this._indexOf.get(entity);
        if (index !== undefined) this._marks[index] = MARKED;
    }

    public entityAt(index: number): Entity {
        return this._entities[index];
    }

    public isGoneAt(index: number): boolean {
        return this._seenSweeps[index] !== this._sweep;
    }

    public isMarkedAt(index: number): boolean {
        return this._marks[index] === MARKED;
    }

    public removeAt(index: number): void {
        const last = this._entities.length - 1, moved = this._entities[last];
        this._indexOf.delete(this._entities[index]);
        if (index !== last) this._indexOf.set(moved, index);
        this._entities[index] = moved;
        this.xs[index] = this.xs[last];
        this.ys[index] = this.ys[last];
        this.values[index] = this.values[last];
        this._marks[index] = this._marks[last];
        this._seenSweeps[index] = this._seenSweeps[last];
        this._entities.length = this.xs.length = this.ys.length = this.values.length = this._marks.length = this._seenSweeps.length = last;
    }
}

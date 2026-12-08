import type {Entity} from "@jsengine/engine/core";

export const NO_SHOT = -1;

const UNSPENT = false;
const SPENT = true;
const NO_LENGTH = 0;
const NO_DIRECTION = 0;

export class ShotShells {
    private readonly _entities: Entity[] = [];
    private readonly _xs: number[] = [];
    private readonly _ys: number[] = [];
    private readonly _directionXs: number[] = [];
    private readonly _directionYs: number[] = [];
    private readonly _owners: number[] = [];
    private readonly _spent: boolean[] = [];

    public get count(): number {
        return this._entities.length;
    }

    public clear(): void {
        this._entities.length = 0;
        this._xs.length = 0;
        this._ys.length = 0;
        this._directionXs.length = 0;
        this._directionYs.length = 0;
        this._owners.length = 0;
        this._spent.length = 0;
    }

    public add(entity: Entity, x: number, y: number, stepX: number, stepY: number, ownerId: number): void {
        this._entities.push(entity);
        this._xs.push(x);
        this._ys.push(y);
        const length = Math.hypot(stepX, stepY);
        this._directionXs.push(length > NO_LENGTH ? stepX / length : NO_DIRECTION);
        this._directionYs.push(length > NO_LENGTH ? stepY / length : NO_DIRECTION);
        this._owners.push(ownerId);
        this._spent.push(UNSPENT);
    }

    public ownerAt(shot: number): number {
        return this._owners[shot];
    }

    public directionXAt(shot: number): number {
        return this._directionXs[shot];
    }

    public directionYAt(shot: number): number {
        return this._directionYs[shot];
    }

    public spend(shot: number): Entity {
        this._spent[shot] = SPENT;
        return this._entities[shot];
    }

    public firstOverlapping(centerX: number, centerY: number, halfX: number, halfY: number, radius: number, sparedOwnerIdOrUndefined: number | undefined): number {
        const reachX = halfX + radius, reachY = halfY + radius;
        for (let shot = 0; shot < this._entities.length; shot++) {
            if (this._spent[shot] || this._owners[shot] === sparedOwnerIdOrUndefined) continue;
            if (Math.abs(this._xs[shot] - centerX) < reachX && Math.abs(this._ys[shot] - centerY) < reachY) return shot;
        }
        return NO_SHOT;
    }
}

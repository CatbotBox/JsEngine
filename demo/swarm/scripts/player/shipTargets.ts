import {BeforeTranslationSystemGroup, NetworkRoles, Resource, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {Ship} from "./shipComponents";
import {SceneShipRemovalSystem} from "./sceneShipRemovalSystem";

const SHIP_COORDINATES = 2;
const SHIP_X = 0;
const SHIP_Y = 1;
const INITIAL_SHIP_CAPACITY = 4;
const CAPACITY_GROWTH_FACTOR = 2;
const SHIP_ROWS = {read: {ship: Ship}};

export const NO_SHIP = -1;

export class ShipTargets extends Resource {
    private _positions = new Float64Array(INITIAL_SHIP_CAPACITY * SHIP_COORDINATES);
    private _count = 0;

    public get count(): number {
        return this._count;
    }

    public clear(): void {
        this._count = 0;
    }

    public add(x: number, y: number): void {
        const index = this._count * SHIP_COORDINATES;
        if (index + SHIP_COORDINATES > this._positions.length) {
            const grown = new Float64Array(this._positions.length * CAPACITY_GROWTH_FACTOR);
            grown.set(this._positions);
            this._positions = grown;
        }
        this._positions[index + SHIP_X] = x;
        this._positions[index + SHIP_Y] = y;
        this._count++;
    }

    public xAt(ship: number): number {
        return this._positions[ship * SHIP_COORDINATES + SHIP_X];
    }

    public yAt(ship: number): number {
        return this._positions[ship * SHIP_COORDINATES + SHIP_Y];
    }

    public nearestTo(x: number, y: number): number {
        const positions = this._positions;
        let nearest = NO_SHIP, nearestSquared = Number.POSITIVE_INFINITY;
        for (let s = 0; s < this._count; s++) {
            const dx = positions[s * SHIP_COORDINATES + SHIP_X] - x, dy = positions[s * SHIP_COORDINATES + SHIP_Y] - y;
            const squared = dx * dx + dy * dy;
            if (squared >= nearestSquared) continue;
            nearest = s;
            nearestSquared = squared;
        }
        return nearest;
    }
}

export class ShipTargetsSystem extends System {
    private _ships = this.createEntityQuery([Ship]);
    private _targets!: ShipTargets;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SceneShipRemovalSystem];
    }

    protected onCreate(): void {
        this._targets = this.world.resources.getOrCreate(ShipTargets);
    }

    onUpdate(): void {
        const targets = this._targets;
        targets.clear();
        this._ships.stream(SHIP_ROWS).consume(({ship}) => targets.add(ship.xUnits, ship.yUnits));
    }
}

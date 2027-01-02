import {Resource} from "@jsengine/engine/core";
import type {Entity, EntityQuery} from "@jsengine/engine/core";
import {Vec} from "@jsengine/engine/math";
import {LocalToWorld} from "@jsengine/engine/translation";
import {WorkSpot} from "./jobComponents";

const WIDEST_WORLD_UNITS = 65536;
const HEAP_ROWS = {read: {heap: WorkSpot, place: LocalToWorld}};
const WITH_ENTITIES = {includeEntity: true} as const;

export interface PlacedSpot {
    readonly entity: Entity;
    readonly number: number;
    readonly x: number;
    readonly y: number;
    readonly coreUnits: number;
}

export class WorkSpots extends Resource {
    public readonly all: PlacedSpot[] = [];

    public gather(heaps: EntityQuery<(typeof WorkSpot | typeof LocalToWorld)[], []>): void {
        this.all.length = 0;
        heaps.stream(HEAP_ROWS, WITH_ENTITIES).consume(({entity, heap: {coreUnits}, place}) => {
            const x = Vec.x(place.position), y = Vec.y(place.position);
            this.all.push({entity, number: Math.round(y) * WIDEST_WORLD_UNITS + Math.round(x), x, y, coreUnits});
        });
    }

    public at(entity: Entity): PlacedSpot | undefined {
        return this.all.find(place => place.entity === entity);
    }

    public numbered(number: number): PlacedSpot | undefined {
        return this.all.find(place => place.number === number);
    }
}

import {Resource} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";

export class PickupContacts extends Resource {
    public readonly pickups: Entity[] = [];

    public record(pickup: Entity): void {
        this.pickups.push(pickup);
    }

    public clear(): void {
        this.pickups.length = 0;
    }
}

import {commandBufferOf, NetworkRoles, System} from "@jsengine/engine/core";
import type {EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {Pickup} from "../components";
import {ShellHitSystem} from "../shellHitSystem";
import {PickupContacts} from "./pickupContacts";

const PICKUP_ROWS = {read: {pickup: Pickup}};
const WITH_ENTITIES = {includeEntity: true} as const;

export class PickupSystem extends System {
    private _pickups = this.createEntityQuery([Pickup]);
    private _contacts!: PickupContacts;
    private _buffer!: EntityCommandBuffer;
    private _tick = 0;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ShellHitSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._pickups);
        this._contacts = this.world.resources.getOrCreate(PickupContacts);
    }

    onUpdate(): void {
        const collected = this._contacts.pickups, entities = this.world.entityManager;
        this._buffer = commandBufferOf(this.world);
        this._tick = this.world.time.tickCount;
        for (const pickup of collected) if (entities.exists(pickup)) this._buffer.destroyEntity(pickup);
        this._pickups.stream(PICKUP_ROWS, WITH_ENTITIES).consume(({entity, pickup}) => {
            if (this._tick >= pickup.expiryTick && !collected.includes(entity)) this._buffer.destroyEntity(entity);
        });
        this._contacts.clear();
    }
}

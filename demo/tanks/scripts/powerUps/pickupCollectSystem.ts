import {ENTITIES_INCLUDING_DISABLED, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, InterpolatedGhost, LagCompensatedPosition, lagCompensatedPositionOf, PredictedSimulationGroup, PredictionTick} from "@jsengine/engine/network";
import {AABBCollider} from "@jsengine/engine/physics";
import {LocalPosition} from "@jsengine/engine/translation";
import {TanksConfig} from "../../generated/resources";
import {isAlive, Pickup, Tank} from "../components";
import {isConnectedClient, ticksOf} from "../session";
import {TankDriveSystem} from "../tankDriveSystem";
import {TankWeaponSystem} from "../tankWeaponSystem";
import {PickupContacts} from "./pickupContacts";
import {powerUpKindAt} from "./powerUps";

const NO_PICKUPS = 0;
const NO_PICKUP_INDEX = -1;
const AVAILABLE = false;
const TAKEN = true;
const PICKUP_ROWS = {read: {pickup: Pickup}};
const COLLECTOR_ROWS = {read: {owner: GhostOwner, collider: AABBCollider, position: LocalPosition}, write: {tank: Tank}};

export class PickupCollectSystem extends System {
    private _collectors = this.createEntityQuery([Tank, GhostOwner, AABBCollider, LocalPosition], [InterpolatedGhost]);
    private _pickups = this.createEntityQuery([Pickup, LocalPosition]);
    private readonly _pickupEntities: Entity[] = [];
    private readonly _pickupKinds: number[] = [];
    private readonly _pickupSerials: number[] = [];
    private readonly _pickupTaken: boolean[] = [];
    private readonly _seen = new LagCompensatedPosition();
    private _config!: TanksConfig;
    private _contactsOrNone: PickupContacts | undefined;
    private _tick = 0;

    protected override systemGroup() {
        return PredictedSimulationGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TankDriveSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TankWeaponSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this.requireAnyForUpdate(this._collectors);
    }

    onUpdate(): void {
        if (this._pickups.entityCountIncludingDisabled() === NO_PICKUPS) return;
        const resources = this.world.resources, prediction = resources.get(PredictionTick);
        this._config = resources.get(TanksConfig);
        this._tick = prediction.tick;
        this._contactsOrNone = prediction.isResimulating || isConnectedClient(this.world) ? undefined : resources.getOrCreate(PickupContacts);
        this.gatherPickups();
        this._collectors.stream(COLLECTOR_ROWS).consume(({owner, collider, position, tank}) => this.collect(owner.connectionId, collider, position.x, position.y, tank));
    }

    private gatherPickups(): void {
        const entities = this._pickupEntities, kinds = this._pickupKinds, serials = this._pickupSerials, taken = this._pickupTaken;
        entities.length = kinds.length = serials.length = taken.length = 0;
        this._pickups.stream(PICKUP_ROWS, ENTITIES_INCLUDING_DISABLED).consume(({entity, pickup}) => {
            if (this._tick >= pickup.expiryTick) return;
            entities.push(entity);
            kinds.push(pickup.kind);
            serials.push(pickup.serial);
            taken.push(AVAILABLE);
        });
    }

    private collect(ownerId: number, collider: Readonly<AABBCollider>, x: number, y: number, tank: Tank): typeof Unchanged | undefined {
        if (!isAlive(tank)) return Unchanged;
        const touched = this.touchedPickup(ownerId, tank.lastPickupSerial, x, y, collider.halfExtentX, collider.halfExtentY);
        if (touched === NO_PICKUP_INDEX) return Unchanged;
        const kind = this._pickupKinds[touched];
        this._pickupTaken[touched] = TAKEN;
        tank.powerUp = kind;
        tank.powerUpUntilTick = this._tick + ticksOf(this.world, powerUpKindAt(this._config, kind).durationMs);
        tank.lastPickupSerial = this._pickupSerials[touched];
        this._contactsOrNone?.record(this._pickupEntities[touched]);
        return undefined;
    }

    private touchedPickup(ownerId: number, lastSerial: number, x: number, y: number, halfX: number, halfY: number): number {
        const seen = this._seen, reach = this._config.powerUps.pickupHalfExtentUnits;
        for (let index = 0; index < this._pickupEntities.length; index++) {
            if (this._pickupTaken[index] || this._pickupSerials[index] === lastSerial) continue;
            if (!lagCompensatedPositionOf(this.world, ownerId, this._pickupEntities[index], seen)) continue;
            if (Math.abs(x - seen.x) < halfX + reach && Math.abs(y - seen.y) < halfY + reach) return index;
        }
        return NO_PICKUP_INDEX;
    }
}

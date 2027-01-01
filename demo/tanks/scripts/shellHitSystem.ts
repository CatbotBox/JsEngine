import {commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer} from "@jsengine/engine/core";
import {Velocity} from "@jsengine/engine/motion";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {LocalPosition} from "@jsengine/engine/translation";
import {TanksConfig} from "../generated/resources";
import {Crate, DESTROYED, isExpired, NO_PICKUP, POWER_UP_OVER, Shell, Tank} from "./components";
import {ShellContacts} from "./shellContacts";
import {ticksOf} from "./session";
import {isShieldedAt} from "./powerUps/powerUps";
import {dropPickup, NO_DROP, pickupDropOf} from "./powerUps/pickupDrops";
import {simulatedTickOf} from "./flow/heldTicks";

const DESTROYED_HIT_POINTS = 0;
const NO_HITS = 0;
const SHELL_ROWS = {read: {shell: Shell}};
const TANK_ROWS = {write: {tank: Tank}};
const CRATE_ROWS = {read: {position: LocalPosition}, write: {crate: Crate, velocity: Velocity}};
const WITH_ENTITIES = {includeEntity: true} as const;

function countOf(entities: readonly Entity[], entity: Entity): number {
    let count = NO_HITS;
    for (let i = 0; i < entities.length; i++) if (entities[i] === entity) count++;
    return count;
}

export class ShellHitSystem extends System {
    private _shells = this.createEntityQuery([Shell]);
    private _tanks = this.createEntityQuery([Tank]);
    private _crates = this.createEntityQuery([Crate, Velocity, LocalPosition]);
    private readonly _hitTanks: Entity[] = [];
    private readonly _hitCrates: Entity[] = [];
    private readonly _pushXs: number[] = [];
    private readonly _pushYs: number[] = [];
    private _contacts!: ShellContacts;
    private _buffer!: EntityCommandBuffer;
    private _config!: TanksConfig;
    private _tick = 0;
    private _noiseTick = 0;
    private _respawnTick = 0;
    private _lastPickupSerial = NO_PICKUP;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this.requireAnyForUpdate(this._shells);
        this._contacts = this.world.resources.getOrCreate(ShellContacts);
    }

    onUpdate(): void {
        this._config = this.world.resources.get(TanksConfig);
        this._buffer = commandBufferOf(this.world);
        this._tick = this.world.time.tickCount;
        this._noiseTick = simulatedTickOf(this.world);
        this._respawnTick = this._tick + ticksOf(this.world, this._config.tank.respawnDelayMs);
        this._hitTanks.length = this._hitCrates.length = this._pushXs.length = this._pushYs.length = 0;
        const contacts = this._contacts;
        for (let contact = 0; contact < contacts.count; contact++) this.queueContact(contacts.targets[contact], contacts.pushXs[contact], contacts.pushYs[contact]);
        contacts.clear();
        this._shells.stream(SHELL_ROWS, WITH_ENTITIES).consume(({entity, shell}) => {
            if (isExpired(shell)) this._buffer.destroyEntity(entity);
        });
        if (this._hitTanks.length > NO_HITS) this._tanks.stream(TANK_ROWS, WITH_ENTITIES).consume(({entity, tank}) => this.hitTank(entity, tank));
        if (this._hitCrates.length > NO_HITS) this._crates.stream(CRATE_ROWS, WITH_ENTITIES).consume(({entity, position, crate, velocity}) => this.hitCrate(entity, position.x, position.y, crate, velocity));
    }

    private queueContact(target: Entity, pushX: number, pushY: number): void {
        if (this.world.entityManager.getComponent<Tank>(target, Tank) !== undefined) {
            this._hitTanks.push(target);
            return;
        }
        this._hitCrates.push(target);
        this._pushXs.push(pushX);
        this._pushYs.push(pushY);
    }

    private hitTank(entity: Entity, tank: Tank): typeof Unchanged | undefined {
        let hits = countOf(this._hitTanks, entity);
        if (hits === NO_HITS) return Unchanged;
        if (isShieldedAt(this._config, tank, this._tick)) {
            tank.powerUpUntilTick = POWER_UP_OVER;
            hits--;
        }
        tank.hitPoints = Math.max(DESTROYED, tank.hitPoints - hits);
        if (tank.hitPoints === DESTROYED) tank.respawnTick = this._respawnTick;
        return undefined;
    }

    private hitCrate(entity: Entity, x: number, y: number, crate: Crate, velocity: Velocity): typeof Unchanged | undefined {
        const push = this._config.crate.shellPushUnitsPerSecond;
        let hits = NO_HITS;
        for (let i = 0; i < this._hitCrates.length; i++) {
            if (this._hitCrates[i] !== entity) continue;
            hits++;
            velocity.xUnitsPerSecond += this._pushXs[i] * push;
            velocity.yUnitsPerSecond += this._pushYs[i] * push;
        }
        if (hits === NO_HITS) return Unchanged;
        crate.hitPoints -= hits;
        if (crate.hitPoints <= DESTROYED_HIT_POINTS) this.breakCrate(entity, crate.noiseKey, x, y);
        return undefined;
    }

    private breakCrate(entity: Entity, noiseKey: number, x: number, y: number): void {
        this._buffer.destroyEntity(entity);
        const kind = pickupDropOf(this._config.powerUps, noiseKey, this._noiseTick);
        if (kind !== NO_DROP) dropPickup(this.world, this._buffer, kind, ++this._lastPickupSerial, x, y);
    }
}

import {commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer} from "@jsengine/engine/core";
import {Velocity} from "@jsengine/engine/motion";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {TanksConfig} from "../generated/config";
import {Crate, isExpired, Shell, Tank} from "./components";
import {ShellContacts} from "./shellContacts";
import {ticksOf} from "./session";

const DESTROYED_HIT_POINTS = 0;
const NO_HITS = 0;
const SHELL_ROWS = {read: {shell: Shell}};
const TANK_ROWS = {write: {tank: Tank}};
const CRATE_ROWS = {write: {crate: Crate, velocity: Velocity}};
const WITH_ENTITIES = {includeEntity: true} as const;

export class ShellHitSystem extends System {
    private _shells = this.createEntityQuery([Shell]);
    private _tanks = this.createEntityQuery([Tank]);
    private _crates = this.createEntityQuery([Crate, Velocity]);
    private readonly _hitTanks: Entity[] = [];
    private readonly _hitCrates: Entity[] = [];
    private readonly _pushXs: number[] = [];
    private readonly _pushYs: number[] = [];
    private _contacts!: ShellContacts;
    private _buffer!: EntityCommandBuffer;
    private _config!: TanksConfig;
    private _respawnTick = 0;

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
        this._respawnTick = this.world.time.tickCount + ticksOf(this.world, this._config.tank.respawnDelayMs);
        this._hitTanks.length = this._hitCrates.length = this._pushXs.length = this._pushYs.length = 0;
        const contacts = this._contacts;
        for (let contact = 0; contact < contacts.count; contact++) this.queueContact(contacts.targets[contact], contacts.pushXs[contact], contacts.pushYs[contact]);
        contacts.clear();
        this._shells.stream(SHELL_ROWS, WITH_ENTITIES).consume(({entity, shell}) => {
            if (isExpired(shell)) this._buffer.destroyEntity(entity);
        });
        if (this._hitTanks.length > NO_HITS) this._tanks.stream(TANK_ROWS, WITH_ENTITIES).consume(({entity, tank}) => this.hitTank(entity, tank));
        if (this._hitCrates.length > NO_HITS) this._crates.stream(CRATE_ROWS, WITH_ENTITIES).consume(({entity, crate, velocity}) => this.hitCrate(entity, crate, velocity));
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
        if (!this._hitTanks.includes(entity)) return Unchanged;
        tank.respawnTick = this._respawnTick;
        return undefined;
    }

    private hitCrate(entity: Entity, crate: Crate, velocity: Velocity): typeof Unchanged | undefined {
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
        if (crate.hitPoints <= DESTROYED_HIT_POINTS) this._buffer.destroyEntity(entity);
        return undefined;
    }
}

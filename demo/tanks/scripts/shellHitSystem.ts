import {commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer} from "@jsengine/engine/core";
import {GhostOwner} from "@jsengine/engine/network";
import {Velocity} from "@jsengine/engine/motion";
import {AfterPhysicsSystemGroup, PhysicsWorld} from "@jsengine/engine/physics";
import {LocalPosition} from "@jsengine/engine/translation";
import {TanksConfig} from "../generated/config";
import {Crate, isAlive, isExpired, isProtectedAt, Shell, Tank} from "./components";
import {ticksOf} from "./session";

const DESTROYED_HIT_POINTS = 0;
const NO_HITS = 0;
const NO_LENGTH = 0;
const NO_DIRECTION = 0;
const SHELL_ROWS = {read: {shell: Shell, position: LocalPosition, owner: GhostOwner}};
const TANK_ROWS = {read: {owner: GhostOwner}, write: {tank: Tank}};
const CRATE_ROWS = {write: {crate: Crate, velocity: Velocity}};
const WITH_ENTITIES = {includeEntity: true} as const;

function countOf<T>(values: readonly T[], value: T): number {
    let count = NO_HITS;
    for (let i = 0; i < values.length; i++) if (values[i] === value) count++;
    return count;
}

export class ShellHitSystem extends System {
    private _shells = this.createEntityQuery([Shell, LocalPosition, GhostOwner]);
    private _tanks = this.createEntityQuery([Tank, GhostOwner]);
    private _crates = this.createEntityQuery([Crate, Velocity]);
    private readonly _hitTanks: Entity[] = [];
    private readonly _killers: number[] = [];
    private readonly _hitCrates: Entity[] = [];
    private readonly _pushXs: number[] = [];
    private readonly _pushYs: number[] = [];
    private _physics!: PhysicsWorld;
    private _buffer!: EntityCommandBuffer;
    private _config!: TanksConfig;
    private _tick = 0;
    private _respawnTick = 0;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this.requireResourceForUpdate(PhysicsWorld);
        this.requireAnyForUpdate(this._shells);
    }

    onUpdate(): void {
        this._config = this.world.resources.get(TanksConfig);
        this._physics = this.world.resources.get(PhysicsWorld);
        this._buffer = commandBufferOf(this.world);
        this._tick = this.world.time.tickCount;
        this._respawnTick = this._tick + ticksOf(this.world, this._config.tank.respawnDelayMs);
        this._hitTanks.length = 0;
        this._killers.length = 0;
        this._hitCrates.length = 0;
        this._pushXs.length = 0;
        this._pushYs.length = 0;
        this._shells.stream(SHELL_ROWS, WITH_ENTITIES).consume(({entity, shell, position, owner}) => {
            if (isExpired(shell) || this.hitFirstTarget(position.x, position.y, position.z, shell, owner.connectionId)) this._buffer.destroyEntity(entity);
        });
        if (this._hitTanks.length > NO_HITS) this._tanks.stream(TANK_ROWS, WITH_ENTITIES).consume(({entity, owner, tank}) => this.hitTank(entity, owner.connectionId, tank));
        if (this._hitCrates.length > NO_HITS) this._crates.stream(CRATE_ROWS, WITH_ENTITIES).consume(({entity, crate, velocity}) => this.hitCrate(entity, crate, velocity));
    }

    private hitFirstTarget(x: number, y: number, z: number, shell: Readonly<Shell>, ownerId: number): boolean {
        const physics = this._physics, touching = physics.overlapSphere(x, y, z, this._config.shell.radiusUnits), hits = physics.hits;
        for (let k = 0; k < touching; k++) {
            const target = physics.entityOf(hits[k]);
            if (this.isVulnerableEnemyTank(target, ownerId)) {
                this._hitTanks.push(target);
                this._killers.push(ownerId);
                return true;
            }
            if (this.isStandingCrate(target)) {
                this.queueCrateHit(target, shell);
                return true;
            }
        }
        return false;
    }

    private isVulnerableEnemyTank(target: Entity, ownerId: number): boolean {
        const entities = this.world.entityManager, tank = entities.getComponent<Tank>(target, Tank);
        if (tank === undefined || !isAlive(tank) || isProtectedAt(tank, this._tick) || this._hitTanks.includes(target)) return false;
        return entities.getComponent<GhostOwner>(target, GhostOwner)?.connectionId !== ownerId;
    }

    private isStandingCrate(target: Entity): boolean {
        const crate = this.world.entityManager.getComponent<Crate>(target, Crate);
        return crate !== undefined && crate.hitPoints - countOf(this._hitCrates, target) > DESTROYED_HIT_POINTS;
    }

    private queueCrateHit(target: Entity, shell: Readonly<Shell>): void {
        const length = Math.hypot(shell.stepXUnits, shell.stepYUnits);
        this._hitCrates.push(target);
        this._pushXs.push(length > NO_LENGTH ? shell.stepXUnits / length : NO_DIRECTION);
        this._pushYs.push(length > NO_LENGTH ? shell.stepYUnits / length : NO_DIRECTION);
    }

    private hitTank(entity: Entity, ownerId: number, tank: Tank): typeof Unchanged | undefined {
        const destroyed = this._hitTanks.includes(entity), kills = countOf(this._killers, ownerId);
        if (!destroyed && kills === NO_HITS) return Unchanged;
        if (destroyed) tank.respawnTick = this._respawnTick;
        tank.kills += kills;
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

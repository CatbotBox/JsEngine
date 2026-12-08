import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, PredictedSimulationGroup} from "@jsengine/engine/network";
import {Velocity} from "@jsengine/engine/motion";
import {AABBCollider} from "@jsengine/engine/physics";
import {LocalPosition} from "@jsengine/engine/translation";
import {TanksConfig} from "../generated/config";
import {ALIVE, Crate, Shell, Tank} from "./components";
import {isSpentShell} from "./shellFlightSystem";
import {NO_SHOT, ShotShells} from "./shotShells";
import {ticksOf} from "./session";

const DESTROYED_HIT_POINTS = 0;
const NO_SPARED_OWNER = undefined;
const SHELL_ROWS = {read: {shell: Shell, position: LocalPosition, owner: GhostOwner}};
const TANK_ROWS = {read: {position: LocalPosition, collider: AABBCollider, owner: GhostOwner}, write: {tank: Tank}};
const KILLER_ROWS = {read: {owner: GhostOwner}, write: {tank: Tank}};
const CRATE_ROWS = {read: {position: LocalPosition, collider: AABBCollider}, write: {crate: Crate, velocity: Velocity}};
const WITH_ENTITIES = {includeEntity: true} as const;

export class ShellHitSystem extends System {
    private _shells = this.createEntityQuery([Shell, LocalPosition, GhostOwner]);
    private _tanks = this.createEntityQuery([Tank, LocalPosition, AABBCollider, GhostOwner]);
    private _crates = this.createEntityQuery([Crate, LocalPosition, AABBCollider, Velocity]);
    private readonly _shots = new ShotShells();
    private readonly _killers: number[] = [];
    private _buffer!: EntityCommandBuffer;
    private _config!: TanksConfig;
    private _respawnTicks = 0;
    private _radiusUnits = 0;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this.requireAnyForUpdate(this._shells);
    }

    onUpdate(): void {
        this._config = this.world.resources.get(TanksConfig);
        this._buffer = commandBufferOf(this.world);
        this._respawnTicks = ticksOf(this.world, this._config.tank.respawnDelayMs);
        this._radiusUnits = this._config.shell.radiusUnits;
        this._shots.clear();
        this._killers.length = 0;
        this._shells.stream(SHELL_ROWS, WITH_ENTITIES).consume(({entity, shell, position, owner}) => {
            if (isSpentShell(shell, this._config.shell.wallBounces)) this._buffer.destroyEntity(entity);
            else this._shots.add(entity, position.x, position.y, shell.stepXUnits, shell.stepYUnits, owner.connectionId);
        });
        if (this._shots.count === 0) return;
        this._tanks.stream(TANK_ROWS).consume(({position, collider, owner, tank}) => {
            if (tank.respawnRemainingTicks > ALIVE) return Unchanged;
            return this.hitTank(this._shots.firstOverlapping(position.x, position.y, collider.halfExtentX, collider.halfExtentY, this._radiusUnits, owner.connectionId), tank);
        });
        if (this._killers.length > 0) this._tanks.stream(KILLER_ROWS).consume(({owner, tank}) => this.creditKills(owner.connectionId, tank));
        this._crates.stream(CRATE_ROWS, WITH_ENTITIES).consume(({entity, position, collider, crate, velocity}) =>
            this.hitCrate(this._shots.firstOverlapping(position.x, position.y, collider.halfExtentX, collider.halfExtentY, this._radiusUnits, NO_SPARED_OWNER), entity, crate, velocity));
    }

    private destroyShot(shot: number): void {
        this._buffer.destroyEntity(this._shots.spend(shot));
    }

    private hitTank(shot: number, tank: Tank): typeof Unchanged | undefined {
        if (shot === NO_SHOT) return Unchanged;
        this._killers.push(this._shots.ownerAt(shot));
        this.destroyShot(shot);
        tank.respawnRemainingTicks = this._respawnTicks;
        return undefined;
    }

    private creditKills(ownerId: number, tank: Tank): typeof Unchanged | undefined {
        let kills = 0;
        for (const killer of this._killers) if (killer === ownerId) kills++;
        if (kills === 0) return Unchanged;
        tank.kills += kills;
        return undefined;
    }

    private hitCrate(shot: number, entity: Entity, crate: Crate, velocity: Velocity): typeof Unchanged | undefined {
        if (shot === NO_SHOT) return Unchanged;
        const push = this._config.crate.shellPushUnitsPerSecond;
        velocity.xUnitsPerSecond += this._shots.directionXAt(shot) * push;
        velocity.yUnitsPerSecond += this._shots.directionYAt(shot) * push;
        this.destroyShot(shot);
        crate.hitPoints--;
        if (crate.hitPoints <= DESTROYED_HIT_POINTS) this._buffer.destroyEntity(entity);
        return undefined;
    }
}

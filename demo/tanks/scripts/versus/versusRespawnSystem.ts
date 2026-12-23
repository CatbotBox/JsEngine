import {NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {NetworkServer} from "@jsengine/engine/network";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {LocalPosition} from "@jsengine/engine/translation";
import {isAlive, Tank} from "../components";
import {isServerHost, isVersus} from "../session";
import {currentArenaOf} from "../campaign";
import {RoundSystem} from "../roundSystem";
import {ShellHitSystem} from "../shellHitSystem";
import {EnemyPositions, farthestSpawnPointIndex, NO_SPAWN_POINT} from "./spawnChoice";

const NO_DEAD_TANKS = 0;
const POSITION_ROWS = {read: {tank: Tank, position: LocalPosition}};
const RESPAWN_ROWS = {write: {tank: Tank}};
const WITH_ENTITIES = {includeEntity: true} as const;

export class VersusRespawnSystem extends System {
    private _tanks = this.createEntityQuery([Tank, LocalPosition]);
    private readonly _enemies = new EnemyPositions();
    private _placedRespawns = new Map<Entity, number>();
    private _stillDead = new Map<Entity, number>();
    private _deadTanks = NO_DEAD_TANKS;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ShellHitSystem, RoundSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(NetworkServer);
        this.requireAnyForUpdate(this._tanks);
    }

    onUpdate(): void {
        if (!isServerHost(this.world) || !isVersus(this.world)) return;
        this._enemies.clear();
        this._deadTanks = NO_DEAD_TANKS;
        this._tanks.stream(POSITION_ROWS).consume(({tank, position}) => {
            if (isAlive(tank)) this._enemies.add(position.x, position.y, tank.team);
            else this._deadTanks++;
        });
        this._stillDead.clear();
        if (this._deadTanks > NO_DEAD_TANKS) this._tanks.stream(RESPAWN_ROWS, WITH_ENTITIES).consume(({entity, tank}) => this.placeRespawn(entity, tank));
        const placed = this._placedRespawns;
        this._placedRespawns = this._stillDead;
        this._stillDead = placed;
    }

    private placeRespawn(entity: Entity, tank: Tank): typeof Unchanged | undefined {
        if (isAlive(tank)) return Unchanged;
        this._stillDead.set(entity, tank.respawnTick);
        if (this._placedRespawns.get(entity) === tank.respawnTick) return Unchanged;
        const points = currentArenaOf(this.world).spawnPoints, chosen = farthestSpawnPointIndex(points, this._enemies, tank.team);
        if (chosen === NO_SPAWN_POINT) return Unchanged;
        const point = points[chosen];
        if (tank.spawnXUnits === point.xUnits && tank.spawnYUnits === point.yUnits && tank.spawnHeading === point.heading) return Unchanged;
        tank.spawnXUnits = point.xUnits;
        tank.spawnYUnits = point.yUnits;
        tank.spawnHeading = point.heading;
        return undefined;
    }
}

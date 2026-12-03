import {BeforeTranslationSystemGroup, commandBufferOf, ENTITIES_INCLUDING_DISABLED, INCLUDING_DISABLED, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {Ghost, GhostOwner, NetworkServer} from "@jsengine/engine/network";
import type {NetworkServerConnection} from "@jsengine/engine/network";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {Ship, ShipCommand} from "../components";
import {SwarmConfig} from "../../generated/config";
import type {CoopConfig, ShipSpawnPoint} from "../../generated/config";
import {isNetworked, SWARM_CONFIG_FILE} from "../session";
import {EnemyLookSystem, ShipEventEffectsSystem} from "../fx/observedEffects";
import {ShipCommandSystem, ShipLookSystem} from "./ship";
import {SwarmUiDisplaySystem} from "../ui/settings/uiDisplay";
import {shipLoadoutOf} from "../augments/augments";
import {isShipModel} from "../flow/runOptions";

const OWNED_SHIP_ROWS = {read: {ship: Ship, owner: GhostOwner}};
const CHOICE_ROWS = {read: {command: ShipCommand}, write: {ship: Ship}};
const SHIP_PREFAB_FIELD = "SwarmConfig.coop.ship";
const NO_SPAWN_POINTS_REASON = "SwarmConfig.coop.spawnPoints is empty: list at least one point to spawn players at";
const NOT_FOUND = -1;

function shipNameOf(connectionId: number): string {
    return `ship ${connectionId}`;
}

export class PlayerShipSystem extends System {
    private _ships = this.createEntityQuery([Ship, GhostOwner, Ghost]);
    private readonly _owners: number[] = [];
    private readonly _spawnXs: number[] = [];
    private readonly _spawnYs: number[] = [];
    private readonly _shipNames = new Map<number, string>();
    private _connections: readonly NetworkServerConnection[] = [];
    private _buffer!: EntityCommandBuffer;
    private _config!: SwarmConfig;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmUiDisplaySystem, ShipCommandSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(NetworkServer);
        this.requireResourceForUpdate(SwarmConfig);
    }

    onUpdate(): void {
        this._connections = this.world.resources.get(NetworkServer).connections;
        this._buffer = commandBufferOf(this.world);
        this._owners.length = 0;
        this._spawnXs.length = 0;
        this._spawnYs.length = 0;
        this._ships.stream(OWNED_SHIP_ROWS, ENTITIES_INCLUDING_DISABLED).consume(({entity, ship, owner}) => {
            if (!this.isConnected(owner.connectionId)) {
                this._buffer.destroyEntity(entity);
                this._shipNames.delete(owner.connectionId);
                return;
            }
            this.claim(owner.connectionId, ship.spawnXUnits, ship.spawnYUnits);
            this.nameShip(entity, owner.connectionId);
        });
        this._config = this.world.resources.get(SwarmConfig);
        this._ships.stream(CHOICE_ROWS, INCLUDING_DISABLED).consume(({command, ship}) => {
            if (command.ship === ship.model || !isShipModel(this._config, command.ship)) return Unchanged;
            ship.model = command.ship;
            return undefined;
        });
        const connections = this._connections, coop = this._config.coop;
        for (let i = 0; i < connections.length; i++) {
            if (!this._owners.includes(connections[i].id)) this.spawnShip(connections[i].id, coop);
        }
    }

    private isConnected(connectionId: number): boolean {
        const connections = this._connections;
        for (let i = 0; i < connections.length; i++) {
            if (connections[i].id === connectionId) return true;
        }
        return false;
    }

    private nameShip(entity: Entity, connectionId: number): void {
        let name = this._shipNames.get(connectionId);
        if (name === undefined) {
            name = shipNameOf(connectionId);
            this._shipNames.set(connectionId, name);
        }
        if (this.world.entityManager.nameOf(entity) !== name) this.world.entityManager.setName(entity, name);
    }

    private claim(connectionId: number, spawnXUnits: number, spawnYUnits: number): void {
        this._owners.push(connectionId);
        this._spawnXs.push(spawnXUnits);
        this._spawnYs.push(spawnYUnits);
    }

    private spawnShip(connectionId: number, coop: CoopConfig): void {
        const point = this.freeSpawnPoint(coop.spawnPoints);
        const spawned = this.world.resources.get(PrefabSpawner).spawn(this._buffer, requirePrefab(coop.ship, SHIP_PREFAB_FIELD, SWARM_CONFIG_FILE));
        spawned.rootComponent(GhostOwner).connectionId = connectionId;
        const ship = spawned.rootComponent(Ship);
        ship.spawnXUnits = point.xUnits;
        ship.spawnYUnits = point.yUnits;
        ship.xUnits = point.xUnits;
        ship.yUnits = point.yUnits;
        ship.invulnerableRemainingMs = this._config.ship.startInvulnerabilityMs;
        ship.magazineShots = shipLoadoutOf(this.world, ship.model).magazineCapacity;
        const position = spawned.rootComponent(LocalPosition);
        position.x = point.xUnits;
        position.y = point.yUnits;
        this.claim(connectionId, point.xUnits, point.yUnits);
    }

    private freeSpawnPoint(points: readonly ShipSpawnPoint[]): ShipSpawnPoint {
        if (points.length === 0) throw new Error(NO_SPAWN_POINTS_REASON);
        for (let i = 0; i < points.length; i++) {
            if (this.claimedPointIndex(points[i]) === NOT_FOUND) return points[i];
        }
        return points[this._owners.length % points.length];
    }

    private claimedPointIndex(point: ShipSpawnPoint): number {
        for (let i = 0; i < this._spawnXs.length; i++) {
            if (this._spawnXs[i] === point.xUnits && this._spawnYs[i] === point.yUnits) return i;
        }
        return NOT_FOUND;
    }
}

export class SceneShipRemovalSystem extends System {
    private _sceneShips = this.createEntityQuery([Ship], [Ghost]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ShipLookSystem, EnemyLookSystem, ShipEventEffectsSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._sceneShips);
    }

    onUpdate(): void {
        if (isNetworked(this.world)) commandBufferOf(this.world).destroyQuery(this._sceneShips);
    }
}

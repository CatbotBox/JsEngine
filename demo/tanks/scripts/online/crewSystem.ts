import {BeforeTranslationSystemGroup, commandBufferOf, ENTITIES_INCLUDING_DISABLED, NetworkRoles, System} from "@jsengine/engine/core";
import type {EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, NetworkServer} from "@jsengine/engine/network";
import type {NetworkServerConnection} from "@jsengine/engine/network";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {TanksConfig} from "../../generated/resources";
import {isServerHost, TANKS_CONFIG_FILE} from "../session";
import {TanksGameFlowSystem} from "../flow/gameFlowSystem";
import {TanksCrew} from "./onlineComponents";

const CREW_PREFAB_FIELD = "TanksConfig.online.crewPrefab";
const CREW_ROWS = {read: {owner: GhostOwner}};

function isJoined(connections: readonly NetworkServerConnection[], connectionId: number): boolean {
    for (let i = 0; i < connections.length; i++) {
        if (connections[i].id === connectionId) return true;
    }
    return false;
}

export class CrewSystem extends System {
    private _crews = this.createEntityQuery([TanksCrew, GhostOwner]);
    private readonly _crewed: number[] = [];
    private _connections: readonly NetworkServerConnection[] = [];
    private _buffer!: EntityCommandBuffer;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TanksGameFlowSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(NetworkServer);
        this.requireResourceForUpdate(TanksConfig);
    }

    onUpdate(): void {
        if (!isServerHost(this.world)) return;
        this._connections = this.world.resources.get(NetworkServer).connections;
        this._buffer = commandBufferOf(this.world);
        this._crewed.length = 0;
        this._crews.stream(CREW_ROWS, ENTITIES_INCLUDING_DISABLED).consume(({entity, owner}) => {
            if (isJoined(this._connections, owner.connectionId)) this._crewed.push(owner.connectionId);
            else this._buffer.destroyEntity(entity);
        });
        for (const connection of this._connections) {
            if (!this._crewed.includes(connection.id)) this.spawnCrew(connection.id);
        }
    }

    private spawnCrew(connectionId: number): void {
        const prefab = requirePrefab(this.world.resources.get(TanksConfig).online.crewPrefab, CREW_PREFAB_FIELD, TANKS_CONFIG_FILE);
        this.world.resources.get(PrefabSpawner).spawn(this._buffer, prefab).rootComponent(GhostOwner).connectionId = connectionId;
        this._crewed.push(connectionId);
    }
}

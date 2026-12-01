import {EntityCommandBufferSystem, EntityQuery} from "../core";
import type {Entity, World} from "../core";
import {NetworkId} from "../network/networkId";
import type {NetworkLinkSettings} from "../network/networkLink";
import {DEFAULT_POSITION_QUANTIZE_STEP, NetworkSettings} from "../network/networkSettings";
import {DataAssets} from "../scene/dataAssets";
import {PrefabSpawner} from "../scene/prefabSpawner";
import type {SpawnedPrefab} from "../scene/prefabTemplate";
import {SceneManager} from "../scene/sceneManager";
import {LocalPosition} from "../translation/localPosition";
import {LocalToWorldSystem} from "../translation/localToWorldSystem";
import type {MemoryNetworkConditions} from "./memoryNetwork";
import {NetworkSessions} from "./networkSessions";
import type {ClientSession, ServerSession} from "./networkSessions";
import {replicationRegistry} from "./replicationComponents";
import {replicationProjectFiles} from "./replicationPrefabs";

export const RIG_TICKS_PER_SECOND = 60;

const MS_PER_SECOND = 1000;
export const RIG_TICK_MS = MS_PER_SECOND / RIG_TICKS_PER_SECOND;

export function spawnPrefab(world: World, path: string): SpawnedPrefab {
    const resources = world.resources;
    const commands = world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
    return resources.get(PrefabSpawner).spawn(commands, resources.get(DataAssets).assets.loadPrefab(path));
}

export interface GhostPosition {
    readonly id: number;
    readonly entity: Entity;
    readonly x: number;
    readonly y: number;
    readonly z: number;
}

export function ghostPositionsIn(world: World): GhostPosition[] {
    const positions: GhostPosition[] = [];
    const query = new EntityQuery(world, [NetworkId, LocalPosition]);
    query.stream({read: {id: NetworkId, position: LocalPosition}}, {includeEntity: true, includeDisabled: true}).consume(({entity, id, position}) => {
        positions.push({id: id.id, entity, x: position.x, y: position.y, z: position.z});
    });
    query.dispose();
    return positions.sort((a, b) => a.id - b.id);
}

export function networkIdsIn(world: World): number[] {
    const ids: number[] = [];
    const query = new EntityQuery(world, [NetworkId]);
    query.stream({read: {id: NetworkId}}, {includeDisabled: true}).consume(({id}) => {
        ids.push(id.id);
    });
    query.dispose();
    return ids.sort((a, b) => a - b);
}

export class ReplicationRig {
    public readonly sessions: NetworkSessions;
    public readonly server: ServerSession;
    public readonly clients: ClientSession[] = [];
    private readonly worlds: World[] = [];

    public constructor(
        conditions?: MemoryNetworkConditions,
        serverSettings?: NetworkLinkSettings,
        private readonly positionQuantizeStep: number = DEFAULT_POSITION_QUANTIZE_STEP,
    ) {
        this.sessions = new NetworkSessions(replicationProjectFiles());
        if (conditions !== undefined) this.sessions.network.conditions = conditions;
        this.server = this.sessions.serverWorld(serverSettings);
        this.server.world.resources.getOrCreate(NetworkSettings).positionQuantizeStep = positionQuantizeStep;
        new SceneManager(this.server.world, replicationRegistry());
        this.worlds.push(this.server.world);
    }

    public addClient(): ClientSession {
        const session = this.sessions.clientWorld();
        session.world.resources.getOrCreate(NetworkSettings).positionQuantizeStep = this.positionQuantizeStep;
        new SceneManager(session.world, replicationRegistry());
        session.world.getOrCreateSystem(LocalToWorldSystem);
        session.client.connect(this.server.url);
        this.clients.push(session);
        this.worlds.push(session.world);
        return session;
    }

    public tick(): void {
        this.sessions.network.advance(RIG_TICK_MS);
        for (const world of this.worlds) world.step();
    }

    public run(ticks: number): void {
        for (let i = 0; i < ticks; i++) this.tick();
    }
}

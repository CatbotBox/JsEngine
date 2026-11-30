import type {Component} from "../core/component";
import type {ComponentType} from "../core/componentType";
import {entityLabel} from "../core/entityLabel";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import type {EntityQuery} from "../core/entityQuery";
import type {EntityStreamOptions} from "../core/entityStreamOptions";
import {NetworkRoles} from "../core/networkRoles";
import {System} from "../core/system";
import {Ghost, NO_PREFAB_SOURCE_PATH} from "./ghost";
import {NetworkId, NO_NETWORK_ID} from "./networkId";
import {NETWORK_SEND_PRIORITY} from "./networkPriorities";
import {NetworkServer} from "./networkServer";
import type {ReplicatedComponentLayout, ReplicationLayout} from "./replicationLayout";
import {ServerGhosts} from "./serverGhosts";
import {ticksPerSnapshotOf} from "./snapshotCadence";

interface GatherStream {
    readonly query: EntityQuery<[typeof NetworkId, ComponentType<Component>]>;
    readonly spec: {readonly read: {readonly id: typeof NetworkId, readonly component: ComponentType<Component>}};
}

const UNREGISTERED_GHOST_ROWS = {read: {ghost: Ghost}};
const WITH_ENTITY: EntityStreamOptions<true> = {includeEntity: true};
const INCLUDING_DISABLED: EntityStreamOptions = {includeDisabled: true};
const NO_SNAPSHOT_DUE = 0;

export class GhostSendSystem extends System {
    private readonly unregistered = this.createEntityQuery([Ghost], [NetworkId]);
    private readonly gatherStreams = new Map<number, GatherStream>();

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    public override priority(): number {
        return NETWORK_SEND_PRIORITY;
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(NetworkServer);
    }

    public onUpdate(): void {
        const resources = this.world.resources;
        const server = resources.get(NetworkServer);
        const ghosts = resources.getOrCreate(ServerGhosts);
        const tick = this.world.time.tickCount;
        const layout = server.replicationLayout;
        this.registerGhosts(ghosts, tick, layout);
        ghosts.trackConnections(server.connections, tick);
        if (tick % ticksPerSnapshotOf(this.world) !== NO_SNAPSHOT_DUE) return;
        ghosts.dropDespawned(this.entityManager);
        if (server.connectionCount === 0) return;
        const snapshot = ghosts.beginSnapshot();
        this.gather(ghosts, layout, snapshot);
        ghosts.sendSnapshots(server.connections, tick, layout, snapshot);
    }

    private registerGhosts(ghosts: ServerGhosts, tick: number, layout: ReplicationLayout): void {
        const commands = this.world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
        const componentCount = layout.components.length;
        this.unregistered.stream(UNREGISTERED_GHOST_ROWS, WITH_ENTITY).consume(({entity, ghost}) => {
            const prefabPath = ghost.prefabSourcePath;
            if (prefabPath === NO_PREFAB_SOURCE_PATH) {
                console.warn(`GhostSendSystem: ${entityLabel(this.world, entity)} has a Ghost but was not spawned from a prefab, so it is never replicated; `
                    + "ghosts placed in a scene are not supported yet, spawn them from a prefab instead");
                commands.addComponent(entity, new NetworkId(NO_NETWORK_ID));
                return;
            }
            commands.addComponent(entity, new NetworkId(ghosts.register(entity, prefabPath, tick, componentCount)));
        });
    }

    private gather(ghosts: ServerGhosts, layout: ReplicationLayout, snapshot: number): void {
        const components = layout.components;
        for (let c = 0; c < components.length; c++) {
            const component = components[c];
            const {query, spec} = this.gatherStreamOf(component);
            query.stream(spec, INCLUDING_DISABLED).consume(row => {
                ghosts.ghostWithId(row.id.id)?.gather(component, row.component as Component, snapshot);
            });
        }
    }

    private gatherStreamOf(component: ReplicatedComponentLayout): GatherStream {
        const type = component.type;
        let stream = this.gatherStreams.get(type.id);
        if (stream === undefined) {
            stream = {query: this.createEntityQuery([NetworkId, type]), spec: {read: {id: NetworkId, component: type}}};
            this.gatherStreams.set(type.id, stream);
        }
        return stream;
    }
}

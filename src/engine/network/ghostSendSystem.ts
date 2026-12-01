import type {Component} from "../core/component";
import type {ComponentType} from "../core/componentType";
import {entityLabel} from "../core/entityLabel";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import type {EntityQuery} from "../core/entityQuery";
import type {ColumnSpan} from "../core/entityQueryStream";
import type {EntityStreamOptions} from "../core/entityStreamOptions";
import {NetworkRoles} from "../core/networkRoles";
import {RootSystemGroup} from "../core/rootSystemGroup";
import {System} from "../core/system";
import {MAT4_FLOATS_SHIFT, MAT4_TRANSLATION_X, MAT4_TRANSLATION_Y, MAT4_TRANSLATION_Z} from "../math/mat4Layout";
import {LocalToWorld} from "../translation/localToWorld";
import {Ghost, GhostMode, NO_GHOST_SPAWN_TICK, NO_PREFAB_SOURCE_PATH} from "./ghost";
import {GhostOwner, NO_GHOST_OWNER} from "./ghostOwner";
import {NO_RELEVANCY_RADIUS} from "./ghostRelevancy";
import {NetworkConnection} from "./networkConnection";
import {NetworkId, NO_NETWORK_ID} from "./networkId";
import {NetworkServer} from "./networkServer";
import {DEFAULT_SNAPSHOT_BANDWIDTH_SETTINGS, NetworkSettings} from "./networkSettings";
import type {SnapshotBandwidthSettings} from "./networkSettings";
import {NetworkStats} from "./networkStats";
import {NetworkViewpoint} from "./networkViewpoint";
import type {ReplicatedComponentLayout, ReplicationLayout} from "./replicationLayout";
import {NO_CHANGE_STAMP, NO_SNAPSHOT, ServerGhosts} from "./serverGhosts";
import {ticksPerSnapshotOf} from "./snapshotCadence";
import {AfterPhysicsSystemGroup} from "../physics/afterPhysicsSystemGroup";
import {SimulationSystemGroup} from "../core/simulationSystemGroup";
import {TransformInterpolationCaptureSystem} from "../rendering/transformInterpolationCaptureSystem";
import type {SystemCtor} from "../core/system";

interface GatherStream {
    readonly query: EntityQuery<[typeof NetworkId, ComponentType<Component>]>;
    readonly spec: {readonly read: {readonly id: typeof NetworkId, readonly component: ComponentType<Component>}};
}

type PlacementSpan = ColumnSpan<"id" | "ghost" | "localToWorld">;

const UNREGISTERED_GHOST_ROWS = {read: {ghost: Ghost}, optional: {owner: GhostOwner}};
const PLACEMENT_ROWS = {read: {id: NetworkId, ghost: Ghost}, optional: {localToWorld: LocalToWorld}};
const VIEWPOINT_ROWS = {read: {connection: NetworkConnection, viewpoint: NetworkViewpoint}};
const WITH_ENTITY: EntityStreamOptions<true> = {includeEntity: true};
const INCLUDING_DISABLED: EntityStreamOptions = {includeDisabled: true};
const INCLUDE_DISABLED = true;
const NO_SNAPSHOT_DUE = 0;

export class GhostSendSystem extends System {
    private readonly unregistered = this.createEntityQuery([Ghost], [NetworkId]);
    private readonly placements = this.createEntityQuery([NetworkId, Ghost]);
    private readonly viewpoints = this.createEntityQuery([NetworkConnection, NetworkViewpoint]);
    private readonly gatherStreams = new Map<number, GatherStream>();
    private readonly changedRows: EntityStreamOptions = {includeDisabled: INCLUDE_DISABLED, filterLastUpdated: NO_CHANGE_STAMP};
    private placedGhosts: ServerGhosts | undefined;
    private placedSnapshot = NO_SNAPSHOT;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return RootSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SimulationSystemGroup, AfterPhysicsSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TransformInterpolationCaptureSystem, EntityCommandBufferSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(NetworkServer);
    }

    public onUpdate(): void {
        const resources = this.world.resources;
        const server = resources.get(NetworkServer);
        const ghosts = resources.getOrCreate(ServerGhosts);
        const stats = resources.getOrCreate(NetworkStats);
        const tick = this.world.time.tickCount;
        const layout = server.replicationLayout;
        this.registerGhosts(ghosts, tick, layout);
        ghosts.trackConnections(server.connections, tick);
        if (tick % ticksPerSnapshotOf(this.world) === NO_SNAPSHOT_DUE) this.sendSnapshot(server, ghosts, stats, tick, layout);
        stats.ghostCount = ghosts.ghostCount;
    }

    private sendSnapshot(server: NetworkServer, ghosts: ServerGhosts, stats: NetworkStats, tick: number, layout: ReplicationLayout): void {
        ghosts.dropDespawned(this.entityManager);
        if (server.connectionCount === 0) return;
        const bandwidth: SnapshotBandwidthSettings = this.world.resources.tryGet(NetworkSettings) ?? DEFAULT_SNAPSHOT_BANDWIDTH_SETTINGS;
        const snapshot = ghosts.beginSnapshot(this.world.changeStamps.advance());
        this.gather(ghosts, layout, snapshot, ghosts.changedSinceStamp);
        this.gatherPlacements(ghosts, snapshot);
        if (bandwidth.relevancyRadiusUnits > NO_RELEVANCY_RADIUS) this.resolveViewpoints(ghosts);
        ghosts.settleComponents(snapshot);
        ghosts.sendSnapshots(server.connections, tick, layout, snapshot, bandwidth);
        stats.lastSnapshotBytes = ghosts.lastSnapshotBytes;
        stats.deferredGhostCount = ghosts.deferredGhosts;
    }

    private registerGhosts(ghosts: ServerGhosts, tick: number, layout: ReplicationLayout): void {
        const commands = this.world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
        this.unregistered.stream(UNREGISTERED_GHOST_ROWS, WITH_ENTITY).consume(({entity, ghost, owner}) => {
            const prefabPath = ghost.prefabSourcePath;
            if (prefabPath === NO_PREFAB_SOURCE_PATH) {
                console.warn(`GhostSendSystem: ${entityLabel(this.world, entity)} has a Ghost but was not spawned from a prefab, so it is never replicated; `
                    + "ghosts placed in a scene are not supported yet, spawn them from a prefab instead");
                commands.addComponent(entity, new NetworkId(NO_NETWORK_ID));
                return;
            }
            const id = ghosts.register(entity, prefabPath, tick, layout);
            commands.addComponent(entity, new NetworkId(id));
            const ownerId = owner?.connectionId ?? NO_GHOST_OWNER;
            if (ghost.mode === GhostMode.OwnerPredicted && ghost.spawnTick !== NO_GHOST_SPAWN_TICK && ownerId !== NO_GHOST_OWNER) ghosts.keyPredictedSpawn(id, ghost.spawnTick, ownerId);
        });
        ghosts.assignPredictedSpawnOrdinals();
    }

    private gather(ghosts: ServerGhosts, layout: ReplicationLayout, snapshot: number, changedSince: number): void {
        const components = layout.components, changedRows = this.changedRows;
        changedRows.filterLastUpdated = changedSince;
        for (let c = 0; c < components.length; c++) {
            const component = components[c];
            const {query, spec} = this.gatherStreamOf(component);
            query.stream(spec, INCLUDING_DISABLED).consume(row => {
                ghosts.ghostWithId(row.id.id)?.gather(component, row.component as Component, snapshot);
            });
            query.stream(spec, changedRows).consume(row => {
                ghosts.ghostWithId(row.id.id)?.markChanged(snapshot);
            });
        }
    }

    private gatherPlacements(ghosts: ServerGhosts, snapshot: number): void {
        this.placedGhosts = ghosts;
        this.placedSnapshot = snapshot;
        this.placements.stream(PLACEMENT_ROWS, INCLUDING_DISABLED).consumeSpans(this.gatherPlacementSpan);
        this.placedGhosts = undefined;
    }

    private readonly gatherPlacementSpan = (span: PlacementSpan): void => {
        const ghosts = this.placedGhosts!, snapshot = this.placedSnapshot;
        const ids = span.stores.id!, settings = span.stores.ghost!, matrices = span.cols.localToWorld;
        for (let i = span.start; i < span.end; i++) {
            const ghost = ghosts.ghostWithId((ids.get(i) as NetworkId).id);
            if (ghost === undefined) continue;
            const setting = settings.get(i) as Ghost;
            ghost.gatherRelevance(setting.importance, setting.alwaysRelevant);
            if (matrices === undefined) continue;
            const offset = i << MAT4_FLOATS_SHIFT;
            ghost.placeAt(matrices[offset + MAT4_TRANSLATION_X], matrices[offset + MAT4_TRANSLATION_Y], matrices[offset + MAT4_TRANSLATION_Z], snapshot);
        }
    };

    private resolveViewpoints(ghosts: ServerGhosts): void {
        const world = this.world;
        ghosts.clearViewpoints();
        this.viewpoints.stream(VIEWPOINT_ROWS).consume(({connection, viewpoint}) => {
            ghosts.resolveViewpoint(world, connection.id, viewpoint.entity);
        });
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

import type {Component} from "../core/component";
import {ComponentType} from "../core/componentType";
import {commandBufferOf} from "../core/entityCommandBufferSystem";
import type {EntityQuery} from "../core/entityQuery";
import {Unchanged} from "../core/entityQueryStream";
import {INCLUDING_DISABLED} from "../core/entityStreamOptions";
import {NetworkRoles} from "../core/networkRoles";
import {System} from "../core/system";
import type {ClientGhost} from "./clientGhost";
import {ClientGhosts} from "./clientGhosts";
import type {GhostSamples} from "./ghostSamples";
import {GhostTeleport} from "./ghostTeleport";
import {NetworkClient} from "./networkClient";
import {NetworkId} from "./networkId";
import {PredictedGhost} from "./predictedGhost";
import {interpolateReplicatedComponentSlots, writeReplicatedComponentSlots} from "./replicatedComponentSlots";
import type {ReplicatedComponentLayout, ReplicationLayout} from "./replicationLayout";
import {interpolationDelaySnapshotsOf, ticksPerSnapshotOf} from "./snapshotCadence";
import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {GhostReceiveSystem} from "./ghostReceiveSystem";
import {InputSystem} from "../input/inputSystem";
import {GcSystem} from "../core/gcSystem";
import type {SystemCtor} from "../core/system";

export const CLOCK_SNAP_THRESHOLD_SNAPSHOTS = 2;
export const CLOCK_CORRECTION_PER_TICK = 0.1;

interface WriteStream {
    readonly query: EntityQuery<[typeof NetworkId, ComponentType<Component>], [typeof PredictedGhost]>;
    readonly spec: {readonly read: {readonly id: typeof NetworkId}, readonly write: {readonly component: ComponentType<Component>}};
}

const NO_BLEND = 0;
const NO_TELEPORT_COMPONENT = -1;
const TELEPORT_COUNT_SLOT = 0;

export class GhostInterpolationSystem extends System {
    private readonly writeStreams = new Map<number, WriteStream>();
    private readonly teleportType = ComponentType.of(GhostTeleport);
    private teleportIndex = NO_TELEPORT_COMPONENT;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [InputSystem, GhostReceiveSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [BeforeTranslationSystemGroup, GcSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
    }

    public onUpdate(): void {
        const resources = this.world.resources;
        const ghosts = resources.tryGet(ClientGhosts);
        if (ghosts === undefined || !ghosts.hasServerTick) return;
        const ticksPerSnapshot = ticksPerSnapshotOf(this.world);
        const targetTick = ghosts.newestServerTick - interpolationDelaySnapshotsOf(this.world) * ticksPerSnapshot;
        ghosts.advanceClock(targetTick, CLOCK_SNAP_THRESHOLD_SNAPSHOTS * ticksPerSnapshot, CLOCK_CORRECTION_PER_TICK);
        ghosts.applyClock(commandBufferOf(this.world));
        if (ghosts.ghostCount === 0) return;
        const layout = resources.get(NetworkClient).replicationLayout;
        this.teleportIndex = this.teleportIndexOf(layout);
        const components = layout.components;
        for (let c = 0; c < components.length; c++) this.writeComponent(ghosts, components[c]);
    }

    private writeComponent(ghosts: ClientGhosts, component: ReplicatedComponentLayout): void {
        const {query, spec} = this.writeStreamOf(component);
        const index = component.index;
        query.stream(spec, INCLUDING_DISABLED).consume(row => {
            const ghost = ghosts.ghostWithId(row.id.id);
            const samples = ghost?.samples;
            if (ghost === undefined || samples === undefined || ghost.isPredicted || !samples.carries(index)) return Unchanged;
            const slots = samples.slots, offset = samples.componentOffset(index), instance = row.component as Component;
            const olderStart = samples.sampleStart(ghost.olderSample) + offset;
            if (ghost.blend === NO_BLEND || this.teleportedBetweenSamples(ghost, samples)) {
                writeReplicatedComponentSlots(component, slots, olderStart, instance);
                return undefined;
            }
            interpolateReplicatedComponentSlots(component, slots, olderStart, slots, samples.sampleStart(ghost.newerSample) + offset, ghost.blend, instance);
            return undefined;
        });
    }

    private teleportIndexOf(layout: ReplicationLayout): number {
        return layout.componentOf(this.teleportType)?.index ?? NO_TELEPORT_COMPONENT;
    }

    private teleportedBetweenSamples(ghost: ClientGhost, samples: GhostSamples): boolean {
        const index = this.teleportIndex;
        if (index === NO_TELEPORT_COMPONENT || !samples.carries(index)) return false;
        const slot = samples.componentOffset(index) + TELEPORT_COUNT_SLOT;
        return samples.slots[samples.sampleStart(ghost.olderSample) + slot] !== samples.slots[samples.sampleStart(ghost.newerSample) + slot];
    }

    private writeStreamOf(component: ReplicatedComponentLayout): WriteStream {
        const type = component.type;
        let stream = this.writeStreams.get(type.id);
        if (stream === undefined) {
            stream = {query: this.createEntityQuery([NetworkId, type], [PredictedGhost]), spec: {read: {id: NetworkId}, write: {component: type}}};
            this.writeStreams.set(type.id, stream);
        }
        return stream;
    }
}

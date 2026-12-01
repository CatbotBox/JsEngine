import {createSystems, NetworkRoles, System} from "../core";
import {NO_NETWORK_CONNECTION_ID} from "../network/networkConnection";
import {NetworkId} from "../network/networkId";
import {NetworkLink, NetworkLinkState} from "../network/networkLink";
import {inputCommandLayoutOf} from "../network/inputCommandLayout";
import {NetworkMessageCodec} from "../network/networkMessageCodec";
import {NETWORK_PROTOCOL_VERSION, NetworkMessageKind} from "../network/networkMessages";
import {wireToReplicatedSlots} from "../network/replicatedFieldCodec";
import {replicationLayoutOf} from "../network/replicationLayout";
import type {ReplicationLayout} from "../network/replicationLayout";
import {ServerGhosts} from "../network/serverGhosts";
import {SnapshotReader} from "../network/snapshotCodec";
import {LocalPosition} from "../translation/localPosition";
import {replicationRegistry} from "./replicationRig";
import type {ReplicationRig} from "./replicationRig";

export type GhostValues = Readonly<Record<string, number[]>>;

export interface ReceivedGhostState {
    readonly id: number;
    readonly components: GhostValues;
}

export interface ReceivedSnapshot {
    readonly serverTick: number;
    readonly prefabs: [number, string][];
    readonly despawned: number[];
    readonly spawned: [number, number][];
    readonly predictedSpawnKeys: [number, number, number][];
    readonly fullStates: ReceivedGhostState[];
    readonly deltas: ReceivedGhostState[];
    readonly bytes: number;
}

interface ProbeGhost {
    readonly carried: Uint8Array;
    readonly wire: Float64Array;
}

export const NO_STEP = 0;

const PROBE_JOIN_TICKS = 20;
const CARRIED = 1;
const NOT_CARRIED = 0;

export class SnapshotProbe {
    public readonly snapshots: ReceivedSnapshot[] = [];
    public connectionId = NO_NETWORK_CONNECTION_ID;
    private readonly link: NetworkLink;
    private readonly codec = new NetworkMessageCodec();
    private readonly reader = new SnapshotReader();
    private readonly ghosts = new Map<number, ProbeGhost>();
    private helloSent = false;

    public constructor(rig: ReplicationRig, private readonly layout: ReplicationLayout = probeLayout(), private readonly inputCommandHash: number = probeInputCommandHash()) {
        this.link = new NetworkLink(rig.sessions.network.now);
        this.link.connect(rig.sessions.network.clientTransport, rig.server.url);
    }

    public pump(): void {
        const link = this.link;
        if (link.state === NetworkLinkState.Open && !this.helloSent) {
            this.helloSent = true;
            link.send(this.codec.encode({
                kind: NetworkMessageKind.Hello,
                protocolVersion: NETWORK_PROTOCOL_VERSION,
                replicationHash: this.layout.hash,
                inputCommandHash: this.inputCommandHash,
            }));
        }
        for (let payload = link.receive(); payload !== undefined; payload = link.receive()) {
            const message = this.codec.decode(payload);
            if (message.kind === NetworkMessageKind.Welcome) this.connectionId = message.connectionId;
            if (message.kind === NetworkMessageKind.Snapshot) this.snapshots.push(this.decode(message.payload));
        }
    }

    public close(): void {
        this.link.close();
    }

    public prefabDefinitions(): [number, string][] {
        return this.snapshots.flatMap(snapshot => snapshot.prefabs);
    }

    public spawns(): [number, number][] {
        return this.snapshots.flatMap(snapshot => snapshot.spawned);
    }

    public spawnedIds(): number[] {
        return this.spawns().map(([id]) => id);
    }

    public predictedSpawnKeys(): [number, number, number][] {
        return this.snapshots.flatMap(snapshot => snapshot.predictedSpawnKeys);
    }

    public despawns(): number[] {
        return this.snapshots.flatMap(snapshot => snapshot.despawned);
    }

    public latest(): ReceivedSnapshot {
        return this.snapshots[this.snapshots.length - 1];
    }

    public knownGhostIds(): number[] {
        return [...this.ghosts.keys()].sort((a, b) => a - b);
    }

    public valuesOf(id: number): GhostValues {
        return this.decodedValues(this.ghosts.get(id)!);
    }

    private decode(body: Uint8Array): ReceivedSnapshot {
        const reader = this.reader, layout = this.layout;
        const serverTick = reader.begin(body);
        const prefabs: [number, string][] = [];
        for (let n = reader.prefabDefinitionCount(); n > 0; n--) {
            reader.readPrefabDefinition();
            prefabs.push([reader.prefabIndex, reader.prefabPath]);
        }
        const despawned: number[] = [];
        for (let n = reader.despawnedGhostCount(); n > 0; n--) {
            const id = reader.readDespawnedGhost();
            despawned.push(id);
            this.ghosts.delete(id);
        }
        const spawned: [number, number][] = [];
        const predictedSpawnKeys: [number, number, number][] = [];
        for (let n = reader.spawnedGhostCount(); n > 0; n--) {
            reader.readSpawnedGhost();
            spawned.push([reader.ghostId, reader.prefabIndex]);
            if (reader.hasPredictedSpawnKey) predictedSpawnKeys.push([reader.ghostId, reader.predictedSpawnTick, reader.predictedSpawnOrdinal]);
            this.ghosts.set(reader.ghostId, {carried: new Uint8Array(layout.components.length), wire: new Float64Array(layout.slotCount)});
        }
        const fullStates: ReceivedGhostState[] = [];
        for (let n = reader.fullStateCount(); n > 0; n--) {
            const componentCount = reader.readFullState();
            const ghost = this.ghosts.get(reader.ghostId)!;
            ghost.carried.fill(NOT_CARRIED);
            for (let c = componentCount; c > 0; c--) {
                const component = reader.readComponentLayout(layout);
                reader.readComponentWire(component, ghost.wire);
                ghost.carried[component.index] = CARRIED;
            }
            fullStates.push({id: reader.ghostId, components: this.decodedValues(ghost)});
        }
        const deltas: ReceivedGhostState[] = [];
        for (let n = reader.deltaCount(); n > 0; n--) {
            const id = reader.readDeltaGhostId();
            const ghost = this.ghosts.get(id)!;
            reader.readGhostDelta(layout, ghost.carried, ghost.wire);
            deltas.push({id, components: this.decodedValues(ghost)});
        }
        reader.finish();
        return {serverTick, prefabs, despawned, spawned, predictedSpawnKeys, fullStates, deltas, bytes: body.length};
    }

    private decodedValues(ghost: ProbeGhost): GhostValues {
        const values = new Float64Array(this.layout.slotCount);
        const components: Record<string, number[]> = {};
        for (const component of this.layout.components) {
            if (ghost.carried[component.index] === NOT_CARRIED) continue;
            wireToReplicatedSlots(component, ghost.wire, values);
            components[component.schema.name] = Array.from(values.subarray(component.slotOffset, component.slotOffset + component.slotCount));
        }
        return components;
    }
}

export class GhostMover extends System {
    public stepXUnits = NO_STEP;
    public writesLeft = 0;
    private readonly drones = this.createEntityQuery([NetworkId, LocalPosition]);

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    public onUpdate(): void {
        if (this.writesLeft === 0) return;
        this.writesLeft--;
        const step = this.stepXUnits;
        this.drones.stream({write: {position: LocalPosition}}).consume(({position}) => {
            position.x += step;
        });
    }
}

export function ghostMoverOf(rig: ReplicationRig): GhostMover {
    createSystems(rig.server.world, [GhostMover], NetworkRoles.Server);
    return rig.server.world.getOrCreateSystem(GhostMover);
}

export function probeLayout(): ReplicationLayout {
    return replicationLayoutOf(replicationRegistry());
}

export function probeInputCommandHash(): number {
    return inputCommandLayoutOf(replicationRegistry(), undefined).hash;
}

export function serverGhostsOf(rig: ReplicationRig): ServerGhosts {
    return rig.server.world.resources.getOrCreate(ServerGhosts);
}

export function runProbes(rig: ReplicationRig, probes: readonly SnapshotProbe[], ticks: number): void {
    for (let i = 0; i < ticks; i++) {
        rig.tick();
        for (const probe of probes) probe.pump();
    }
}

export function runSnapshots(rig: ReplicationRig, probes: readonly SnapshotProbe[], count: number): void {
    const ghosts = serverGhostsOf(rig);
    const target = ghosts.latestSnapshot + count;
    while (ghosts.latestSnapshot < target) runProbes(rig, probes, 1);
    rig.sessions.network.advance(0);
    for (const probe of probes) probe.pump();
}

export function joinedProbe(rig: ReplicationRig): SnapshotProbe {
    const probe = new SnapshotProbe(rig);
    runProbes(rig, [probe], PROBE_JOIN_TICKS);
    if (probe.connectionId === NO_NETWORK_CONNECTION_ID) throw new Error(`the snapshot probe did not join within ${PROBE_JOIN_TICKS} ticks`);
    return probe;
}

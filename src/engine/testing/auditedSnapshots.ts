import {NULL_ENTITY} from "../core";
import type {Component, Entity, World} from "../core";
import {Ghost} from "../network/ghost";
import {GhostOwner, NO_GHOST_OWNER} from "../network/ghostOwner";
import {NetworkId, NO_NETWORK_ID} from "../network/networkId";
import {NetworkLink, NetworkLinkState} from "../network/networkLink";
import {NetworkMessageCodec} from "../network/networkMessageCodec";
import {NETWORK_PROTOCOL_VERSION, NetworkMessageKind} from "../network/networkMessages";
import {NO_NETWORK_CONNECTION_ID} from "../network/networkConnection";
import {NetworkSettings} from "../network/networkSettings";
import {NetworkViewpoint} from "../network/networkViewpoint";
import {NO_RELEVANCY_RADIUS, relevancyExitRadiusOf} from "../network/ghostRelevancy";
import {readReplicatedComponentWire} from "../network/replicatedFieldCodec";
import {replicatedValuesDiffer} from "../network/replicatedValueDiff";
import type {ReplicationLayout} from "../network/replicationLayout";
import {SnapshotReader, SnapshotWriter} from "../network/snapshotCodec";
import {asFloat32Array} from "../math/types/vec";
import {MAT4_TRANSLATION_X, MAT4_TRANSLATION_Y, MAT4_TRANSLATION_Z} from "../math/mat4Layout";
import {LocalToWorld} from "../translation/localToWorld";
import type {ReplicationRig} from "./replicationRig";
import {probeInputCommandHash} from "./snapshotProbe";

const CARRIED = 1;
const NOT_CARRIED = 0;
const SEES_EVERYTHING = undefined;
const NOT_PLACED = undefined;

interface Place {
    readonly x: number;
    readonly y: number;
    readonly z: number;
}

interface GhostWire {
    readonly carried: Uint8Array;
    readonly wire: Float64Array;
}

interface TrueGhost extends GhostWire {
    readonly ownerId: number;
    readonly isAlwaysRelevant: boolean;
    readonly placeOrNone: Place | undefined;
}

export interface ServerTruth {
    readonly ghosts: ReadonlyMap<number, TrueGhost>;
    readonly viewpoints: ReadonlyMap<number, Place>;
    readonly radiusUnits: number;
    readonly isLimited: boolean;
}

function placeOf(world: World, entity: Entity): Place | undefined {
    if (entity === NULL_ENTITY || !world.entityManager.exists(entity)) return NOT_PLACED;
    const localToWorld = world.entityManager.getComponent<LocalToWorld>(entity, LocalToWorld);
    if (localToWorld === undefined) return NOT_PLACED;
    const matrix = asFloat32Array(localToWorld.matrix);
    return {x: matrix[MAT4_TRANSLATION_X], y: matrix[MAT4_TRANSLATION_Y], z: matrix[MAT4_TRANSLATION_Z]};
}

function distanceSquared(a: Place, b: Place): number {
    return (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
}

function trueGhostOf(world: World, entity: Entity, layout: ReplicationLayout): TrueGhost {
    const entities = world.entityManager, carried = new Uint8Array(layout.components.length), wire = new Float64Array(layout.slotCount);
    for (const component of layout.components) {
        const instance = entities.getComponent<Component>(entity, component.type);
        if (instance === undefined) continue;
        carried[component.index] = CARRIED;
        readReplicatedComponentWire(component, instance, wire);
    }
    return {
        carried,
        wire,
        ownerId: entities.getComponent<GhostOwner>(entity, GhostOwner)?.connectionId ?? NO_GHOST_OWNER,
        isAlwaysRelevant: entities.getComponent<Ghost>(entity, Ghost)!.alwaysRelevant,
        placeOrNone: placeOf(world, entity),
    };
}

export function serverTruthOf(rig: ReplicationRig, entities: Iterable<Entity>, layout: ReplicationLayout, isLimited: boolean): ServerTruth {
    const {world, server} = rig.server, ghosts = new Map<number, TrueGhost>(), viewpoints = new Map<number, Place>(), settings = world.resources.get(NetworkSettings);
    for (const entity of entities) {
        const id = world.entityManager.getComponent<NetworkId>(entity, NetworkId)?.id ?? NO_NETWORK_ID;
        if (id !== NO_NETWORK_ID) ghosts.set(id, trueGhostOf(world, entity, layout));
    }
    for (const {id, entity} of server.connections) {
        const viewpoint = world.entityManager.getComponent<NetworkViewpoint>(entity, NetworkViewpoint)?.entity ?? NULL_ENTITY, place = placeOf(world, viewpoint);
        if (place !== NOT_PLACED) viewpoints.set(id, place);
    }
    return {ghosts, viewpoints, radiusUnits: settings.relevancyRadiusUnits, isLimited};
}

function maySee(truth: ServerTruth, ghost: TrueGhost, connectionId: number, isKnown: boolean): boolean {
    const {radiusUnits} = truth, viewpoint = radiusUnits === NO_RELEVANCY_RADIUS ? SEES_EVERYTHING : truth.viewpoints.get(connectionId), place = ghost.placeOrNone;
    if (viewpoint === SEES_EVERYTHING || place === NOT_PLACED || ghost.isAlwaysRelevant || ghost.ownerId === connectionId) return true;
    return distanceSquared(place, viewpoint) <= (isKnown ? relevancyExitRadiusOf(radiusUnits) : radiusUnits) ** 2;
}

function holdsTruth(layout: ReplicationLayout, held: GhostWire, truth: TrueGhost): boolean {
    return held.carried.every((carried, index) => carried === truth.carried[index]) && !replicatedValuesDiffer(layout, truth.carried, truth.wire, held.wire);
}

export class AuditedClient {
    public connectionId = NO_NETWORK_CONNECTION_ID;
    public audits = 0;
    public auditedDeltas = 0;
    public auditedFullStates = 0;
    public staleGhosts = 0;
    public readonly payloads: Uint8Array[] = [];
    private readonly link: NetworkLink;
    private readonly codec = new NetworkMessageCodec();
    private readonly reader = new SnapshotReader();
    private readonly writer = new SnapshotWriter();
    private readonly held = new Map<number, GhostWire>();
    private saidHello = false;

    public constructor(rig: ReplicationRig, private readonly layout: ReplicationLayout, private readonly truthAt: (serverTick: number) => ServerTruth) {
        this.link = new NetworkLink(rig.sessions.network.now);
        this.link.connect(rig.sessions.network.clientTransport, rig.server.url);
    }

    public get isClosed(): boolean {
        return this.link.state === NetworkLinkState.Closed;
    }

    public leave(): void {
        this.link.close();
    }

    public pump(): void {
        const {link, codec} = this;
        if (link.state === NetworkLinkState.Open && !this.saidHello) {
            this.saidHello = true;
            link.send(codec.encode({kind: NetworkMessageKind.Hello, protocolVersion: NETWORK_PROTOCOL_VERSION, replicationHash: this.layout.hash, inputCommandHash: probeInputCommandHash()}));
        }
        for (let payload = link.receive(); payload !== undefined; payload = link.receive()) {
            const message = codec.decode(payload);
            if (message.kind === NetworkMessageKind.Welcome) this.connectionId = message.connectionId;
            if (message.kind !== NetworkMessageKind.Snapshot) continue;
            this.payloads.push(message.payload);
            this.audit(message.payload);
        }
    }

    private audit(payload: Uint8Array): void {
        const {reader, writer, held, layout} = this, tick = reader.begin(payload), truth = this.truthAt(tick);
        const fail = (problem: string): never => {
            throw new Error(`connection ${this.connectionId}, server tick ${tick}: ${problem}`);
        };
        const visible = new Set([...truth.ghosts].filter(([id, ghost]) => maySee(truth, ghost, this.connectionId, held.has(id))).map(([id]) => id));
        const mentioned = new Set<number>();
        const visibleTruthOf = (id: number): TrueGhost => {
            if (!visible.has(id)) fail(`ghost ${id} was sent, but this connection may not see it`);
            mentioned.add(id);
            return truth.ghosts.get(id)!;
        };
        writer.begin(tick);
        const definitions = reader.prefabDefinitionCount();
        writer.prefabDefinitions(definitions);
        for (let left = definitions; left > 0; left--) {
            reader.readPrefabDefinition();
            writer.prefabDefinition(reader.prefabIndex, reader.prefabPath);
        }
        const despawns = reader.despawnedGhostCount();
        writer.despawnedGhosts(despawns);
        for (let left = despawns; left > 0; left--) {
            const id = reader.readDespawnedGhost();
            if (visible.has(id) || !held.delete(id)) fail(`ghost ${id} was despawned, but this connection may see it or never had it`);
            writer.despawnedGhost(id);
        }
        const spawns = reader.spawnedGhostCount();
        writer.spawnedGhosts(spawns);
        for (let left = spawns; left > 0; left--) {
            reader.readSpawnedGhost();
            const id = reader.ghostId;
            visibleTruthOf(id);
            if (held.has(id)) fail(`ghost ${id} was spawned twice`);
            held.set(id, {carried: new Uint8Array(layout.components.length), wire: new Float64Array(layout.slotCount)});
            writer.spawnedGhost(id, reader.prefabIndex);
        }
        const fullStates = reader.fullStateCount();
        writer.fullStates(fullStates);
        for (let left = fullStates; left > 0; left--) {
            const components = reader.readFullState(), id = reader.ghostId, {carried, wire} = held.get(id)!, {carried: trueCarried, wire: trueWire} = visibleTruthOf(id);
            carried.fill(NOT_CARRIED);
            for (let c = components; c > 0; c--) {
                const component = reader.readComponentLayout(layout);
                reader.readComponentWire(component, wire);
                carried[component.index] = CARRIED;
            }
            writer.fullState(id, trueCarried.reduce((sum, each) => sum + each, 0));
            for (const component of layout.components) if (trueCarried[component.index] === CARRIED) writer.componentStateFromWire(component, trueWire);
        }
        const deltas = reader.deltaCount();
        writer.deltas(deltas);
        for (let left = deltas; left > 0; left--) {
            const id = reader.readDeltaGhostId(), {carried, wire} = held.get(id)!, {carried: trueCarried, wire: trueWire} = visibleTruthOf(id);
            if (!replicatedValuesDiffer(layout, trueCarried, trueWire, wire)) fail(`ghost ${id} was sent without a change`);
            writer.ghostDelta(id, layout, trueCarried, trueWire, wire);
            reader.readGhostDelta(layout, carried, wire);
        }
        reader.finish();
        if (Buffer.compare(payload, writer.finish()) !== 0) fail("the bytes differ from those of an encoding for this connection alone");
        this.requireTruth(truth, visible, mentioned, fail);
        this.audits++;
        this.auditedDeltas += deltas;
        this.auditedFullStates += fullStates;
    }

    private requireTruth(truth: ServerTruth, visible: ReadonlySet<number>, mentioned: ReadonlySet<number>, fail: (problem: string) => never): void {
        for (const id of this.held.keys()) if (!visible.has(id)) fail(`this connection keeps ghost ${id}, which it may not see`);
        for (const id of visible) {
            const held = this.held.get(id);
            if (held !== undefined && holdsTruth(this.layout, held, truth.ghosts.get(id)!)) continue;
            if (mentioned.has(id) || !truth.isLimited) fail(`ghost ${id} is ${held === undefined ? "missing" : "not what the server has"}`);
            this.staleGhosts++;
        }
    }
}

import type {Component} from "../core/component";
import {ComponentType} from "../core/componentType";
import type {Entity} from "../core/entity";
import type {EntityArchetype} from "../core/entityArchetype";
import {getOwner} from "../core/ownership";
import type {World} from "../core/world";
import {LocalPosition} from "../translation/localPosition";
import type {ClientGhost} from "./clientGhost";
import {ClientGhosts} from "./clientGhosts";
import {ClientInputCommands, NO_PREDICTED_TICK, OLDEST_SENT_INPUT_TICKS_BEHIND} from "./clientInputCommands";
import {GhostOwner, NO_GHOST_OWNER} from "./ghostOwner";
import {teleportComponentIndexOf, teleportedBetweenSamples} from "./ghostSamples";
import type {SampleBracket} from "./ghostSamples";
import {NO_VIEW_TICK} from "./inputCommandCodec";
import {LagCompensated} from "./lagCompensated";
import type {LagCompensatedPosition} from "./lagCompensatedPosition";
import {LagCompensationHistory} from "./lagCompensationHistory";
import {NetworkClient, NetworkClientState} from "./networkClient";
import {NetworkId, NO_NETWORK_ID} from "./networkId";
import {NetworkServer} from "./networkServer";
import type {NetworkServerConnection} from "./networkServer";
import {PredictedGhost} from "./predictedGhost";
import {NO_SIMULATED_TICK, PredictionTick} from "./predictionTick";
import {ticksPerSnapshotOf} from "./snapshotCadence";

const NOT_COMPENSATED = undefined;
const NOT_SEEN = false;
const SEEN = true;
const NO_SAMPLE = 0;
const NO_BLEND = 0;
const NO_SAMPLES = 0;
const POSITION_XYZ_FIELD = 0;
const SCRATCH_BRACKET: SampleBracket = {olderSample: NO_SAMPLE, newerSample: NO_SAMPLE, blend: NO_BLEND};

type Lookup = boolean | typeof NOT_COMPENSATED;

export function extrapolatedViewTick(commandViewTick: number, commandTick: number, tick: number): number {
    const ticksSinceCommand = tick - commandTick;
    if (commandViewTick === NO_VIEW_TICK || ticksSinceCommand > OLDEST_SENT_INPUT_TICKS_BEHIND) return NO_VIEW_TICK;
    return commandViewTick + ticksSinceCommand;
}

export function isUnsentPredictedTick(commands: ClientInputCommands, tick: number): boolean {
    return tick === commands.predictedTick && tick > commands.lastSentInputTick;
}

function serverViewTickOf(connection: NetworkServerConnection, tick: number): number {
    const inputs = connection.inputs;
    return extrapolatedViewTick(inputs.appliedViewTick, inputs.appliedInputTick, tick);
}

function clientViewTickOf(commands: ClientInputCommands, ghosts: ClientGhosts, tick: number): number {
    if (isUnsentPredictedTick(commands, tick)) {
        commands.markViewTickRead(tick);
        return ghosts.viewTick;
    }
    const sentTick = commands.sentInputTickAtOrBefore(tick);
    return sentTick === NO_PREDICTED_TICK ? NO_VIEW_TICK : extrapolatedViewTick(commands.sentViewTickAt(sentTick), sentTick, tick);
}

function componentAt<T extends Component>(archetype: EntityArchetype, row: number, type: ComponentType<T>): T | undefined {
    return archetype.getColumn(type)?.get(row) as T | undefined;
}

function hasComponent(archetype: EntityArchetype, type: ComponentType<Component>): boolean {
    return archetype.getColumn(type) !== undefined;
}

function ghostIdOrNoneOf(archetype: EntityArchetype, row: number): number {
    return componentAt(archetype, row, ComponentType.of(NetworkId))?.id ?? NO_NETWORK_ID;
}

function isCompensatedTarget(archetype: EntityArchetype, row: number, viewerConnectionId: number): boolean {
    if (!hasComponent(archetype, ComponentType.of(LagCompensated)) || ghostIdOrNoneOf(archetype, row) === NO_NETWORK_ID) return false;
    return componentAt(archetype, row, ComponentType.of(GhostOwner))?.connectionId !== viewerConnectionId;
}

function sampledPositionOf(ghost: ClientGhost, client: NetworkClient, viewTick: number, out: LagCompensatedPosition): boolean {
    const samples = ghost.samples;
    if (samples === undefined || samples.count === NO_SAMPLES || viewTick < ghost.spawnTick) return NOT_SEEN;
    const layout = client.replicationLayout, position = layout.componentOf(ComponentType.of(LocalPosition));
    if (position === undefined || !samples.carries(position.index)) return NOT_SEEN;
    const bracket = SCRATCH_BRACKET, slots = samples.slots;
    samples.bracket(viewTick, bracket);
    const offset = samples.componentOffset(position.index) + position.fields[POSITION_XYZ_FIELD].slotOffset;
    const olderStart = samples.sampleStart(bracket.olderSample) + offset;
    if (bracket.blend === NO_BLEND || teleportedBetweenSamples(samples, teleportComponentIndexOf(layout), bracket)) out.copyFrom(slots, olderStart);
    else out.lerpBetween(slots, olderStart, slots, samples.sampleStart(bracket.newerSample) + offset, bracket.blend);
    return SEEN;
}

function serverPositionOf(world: World, server: NetworkServer, viewerConnectionId: number, entity: Entity, tick: number, out: LagCompensatedPosition): Lookup {
    const connection = server.connectionWithId(viewerConnectionId);
    if (connection === undefined) return NOT_COMPENSATED;
    const viewTick = serverViewTickOf(connection, tick);
    if (viewTick === NO_VIEW_TICK) return NOT_COMPENSATED;
    return world.resources.tryGet(LagCompensationHistory)?.positionAt(entity, viewTick, ticksPerSnapshotOf(world), out) ?? NOT_SEEN;
}

function clientPositionOf(world: World, client: NetworkClient, archetype: EntityArchetype, row: number, tick: number, out: LagCompensatedPosition): Lookup {
    if (hasComponent(archetype, ComponentType.of(PredictedGhost))) return NOT_COMPENSATED;
    const resources = world.resources, connectionId = client.connectionId;
    const commands = resources.tryGet(ClientInputCommands), ghosts = resources.tryGet(ClientGhosts);
    if (commands === undefined || ghosts === undefined || commands.connectionId !== connectionId || ghosts.connectionId !== connectionId) return NOT_COMPENSATED;
    const viewTick = clientViewTickOf(commands, ghosts, tick);
    if (viewTick === NO_VIEW_TICK) return NOT_COMPENSATED;
    const ghost = ghosts.ghostWithId(ghostIdOrNoneOf(archetype, row));
    return ghost === undefined ? NOT_SEEN : sampledPositionOf(ghost, client, viewTick, out);
}

function compensatedPositionOf(world: World, viewerConnectionId: number, entity: Entity, archetype: EntityArchetype, row: number, out: LagCompensatedPosition): Lookup {
    if (viewerConnectionId === NO_GHOST_OWNER || !isCompensatedTarget(archetype, row, viewerConnectionId)) return NOT_COMPENSATED;
    const resources = world.resources, tick = resources.tryGet(PredictionTick)?.tick ?? NO_SIMULATED_TICK;
    if (tick === NO_SIMULATED_TICK) return NOT_COMPENSATED;
    const server = resources.tryGet(NetworkServer);
    if (server !== undefined) return serverPositionOf(world, server, viewerConnectionId, entity, tick, out);
    const client = resources.tryGet(NetworkClient);
    if (client === undefined || client.state !== NetworkClientState.Connected || client.connectionId !== viewerConnectionId) return NOT_COMPENSATED;
    return clientPositionOf(world, client, archetype, row, tick, out);
}

export function lagCompensatedPositionOf(world: World, viewerConnectionId: number, entity: Entity, out: LagCompensatedPosition): boolean {
    const archetype = getOwner(world, entity);
    const row = archetype?.getIndexOfEntity(entity);
    const positions = archetype?.getColumn(ComponentType.of(LocalPosition))?.f32Data;
    if (archetype === undefined || row === undefined || positions === undefined) return NOT_SEEN;
    const compensated = compensatedPositionOf(world, viewerConnectionId, entity, archetype, row, out);
    if (compensated !== NOT_COMPENSATED) return compensated;
    out.copyFrom(positions, row * LocalPosition.f32Width);
    return SEEN;
}

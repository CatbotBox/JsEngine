import type {Component} from "../core/component";
import {ComponentType} from "../core/componentType";
import {EntityQuery} from "../core/entityQuery";
import {Unchanged} from "../core/entityQueryStream";
import type {EntityStreamOptions} from "../core/entityStreamOptions";
import {Input} from "../input/input";
import {InputMap} from "../input/inputMap";
import {LocalPosition} from "../translation/localPosition";
import type {DeepReadonly} from "../util/tokenUtils";
import {ACTION_NOT_HELD, ActionInput} from "./actionInput";
import type {ClientGhost} from "./clientGhost";
import {ClientGhosts} from "./clientGhosts";
import {ClientInputCommands, NO_PREDICTED_TICK} from "./clientInputCommands";
import {PREDICTION_HISTORY_CAPACITY_TICKS} from "./ghostPrediction";
import type {GhostPrediction} from "./ghostPrediction";
import {InputCommandReader} from "./inputCommandCodec";
import type {InputCommandLayout} from "./inputCommandLayout";
import {InputCommandStage} from "./inputCommandStage";
import {InputMapActionOrder} from "./inputMapActionOrder";
import type {NetworkClient} from "./networkClient";
import {NO_NETWORK_CONNECTION_ID} from "./networkConnection";
import {NetworkId} from "./networkId";
import {predictionCorrectionSettingsOf} from "./networkSettings";
import {NetworkStats} from "./networkStats";
import {PredictedGhost} from "./predictedGhost";
import type {PredictedSimulationGroup} from "./predictedSimulationGroup";
import {readReplicatedComponentSlots, writeReplicatedComponentSlots} from "./replicatedComponentSlots";
import {readReplicatedComponentWire, wireToReplicatedSlots} from "./replicatedFieldCodec";
import type {ReplicatedComponentLayout, ReplicationLayout} from "./replicationLayout";
import {writeStagedActionInput, writeStagedComponentInput} from "./stagedInputs";

export const MAX_RESIMULATED_TICKS = PREDICTION_HISTORY_CAPACITY_TICKS - 1;
export const MAX_PREDICTED_STEPS_PER_UPDATE = PREDICTION_HISTORY_CAPACITY_TICKS;

type PredictedComponentQuery = EntityQuery<[typeof NetworkId, typeof PredictedGhost, ComponentType<Component>]>;
type WriteResult = typeof Unchanged | undefined;

interface PredictedComponentStream {
    readonly query: PredictedComponentQuery;
    readonly reading: {readonly read: {readonly id: typeof NetworkId, readonly component: ComponentType<Component>}};
    readonly writing: {readonly read: {readonly id: typeof NetworkId}, readonly write: {readonly component: ComponentType<Component>}};
}

interface PredictedComponentRow {
    readonly id: DeepReadonly<NetworkId>;
    readonly component: unknown;
}

type ReadVisit = (row: PredictedComponentRow) => void;
type WriteVisit = (row: PredictedComponentRow) => WriteResult;

interface CorrectionRow {
    readonly id: DeepReadonly<NetworkId>;
    readonly position: DeepReadonly<LocalPosition>;
    readonly predicted: PredictedGhost;
}

const CORRECTION_ROWS = {read: {id: NetworkId, position: LocalPosition}, write: {predicted: PredictedGhost}};
const INCLUDING_DISABLED: EntityStreamOptions = {includeDisabled: true};
const RESIMULATING = true;
const NOT_RESIMULATING = false;
const EVERY_PENDING_SPAWN = true;
const UNSPAWNED_PENDING_SPAWNS = false;
const NO_SPAWN_MISSED_TICKS = false;
const NO_SERVER_TICK = -1;
const NO_STAGED_INPUT_TICK = -1;
const NEXT_TICK = 1;
const NO_COUNT = 0;
const NO_UNITS = 0;
const NO_MS = 0;
const NO_ACTIONS = 0;
const NO_SLOTS = 0;
const NO_VALUE = 0;

function clearActionInput(input: ActionInput): boolean {
    const held = input.held, values = input.values;
    let changed = false;
    for (let i = 0; i < held.length; i++) {
        if (held[i] === ACTION_NOT_HELD && values[i] === NO_VALUE) continue;
        held[i] = ACTION_NOT_HELD;
        values[i] = NO_VALUE;
        changed = true;
    }
    return changed;
}

export class ClientPrediction {
    private readonly streams = new Map<number, PredictedComponentStream>();
    private readonly corrections: EntityQuery<[typeof NetworkId, typeof PredictedGhost, typeof LocalPosition]>;
    private readonly actionInputType = ComponentType.of(ActionInput);
    private readonly positionType = ComponentType.of(LocalPosition);
    private readonly reader = new InputCommandReader();
    private readonly stage = new InputCommandStage();
    private readonly order = new InputMapActionOrder();
    private connectionId = NO_NETWORK_CONNECTION_ID;
    private simulatedTick = NO_PREDICTED_TICK;
    private checkedServerTick = NO_SERVER_TICK;
    private stagedInputTick = NO_STAGED_INPUT_TICK;
    private stagedInputLayout: InputCommandLayout | undefined;
    private isLiveInputSaved = false;
    private mispredictionCount = NO_COUNT;
    private resimulatedTickCount = NO_COUNT;
    private ghosts: ClientGhosts | undefined;
    private inputLayout: InputCommandLayout | undefined;
    private component: ReplicatedComponentLayout | undefined;
    private handleCount = NO_ACTIONS;
    private smoothingMs = NO_MS;
    private snapDistanceUnits = NO_UNITS;
    private slots = new Float64Array(NO_SLOTS);
    private inputWire = new Float64Array(NO_SLOTS);
    private inputSlots = new Float64Array(NO_SLOTS);
    private restoreTick = NO_PREDICTED_TICK;
    private restoresEveryPendingSpawn = EVERY_PENDING_SPAWN;

    public constructor(private readonly group: PredictedSimulationGroup) {
        this.corrections = new EntityQuery(group, [NetworkId, PredictedGhost, LocalPosition]);
    }

    public update(client: NetworkClient): void {
        const resources = this.group.world.resources;
        if (client.connectionId !== this.connectionId) this.reset(client.connectionId);
        const commands = resources.tryGet(ClientInputCommands), ghosts = resources.tryGet(ClientGhosts);
        const connectionId = this.connectionId;
        if (commands !== undefined && ghosts !== undefined && commands.connectionId === connectionId && ghosts.connectionId === connectionId && commands.hasPredictedTick) {
            this.predict(client, commands, ghosts);
        }
        const stats = resources.getOrCreate(NetworkStats);
        stats.mispredictionCount = this.mispredictionCount;
        stats.resimulatedTickCount = this.resimulatedTickCount;
    }

    private reset(connectionId: number): void {
        this.connectionId = connectionId;
        this.simulatedTick = NO_PREDICTED_TICK;
        this.checkedServerTick = NO_SERVER_TICK;
        this.stagedInputTick = NO_STAGED_INPUT_TICK;
        this.stagedInputLayout = undefined;
        this.stage.clear();
        this.mispredictionCount = NO_COUNT;
        this.resimulatedTickCount = NO_COUNT;
    }

    private predict(client: NetworkClient, commands: ClientInputCommands, ghosts: ClientGhosts): void {
        const targetTick = commands.predictedTick, layout = client.replicationLayout;
        if (this.simulatedTick === NO_PREDICTED_TICK) this.simulatedTick = targetTick - commands.predictedTicksAdvanced;
        this.begin(client, ghosts, layout);
        this.markReadyGhosts(ghosts);
        const spawnMissedTicks = this.recordNewSpawns(ghosts, layout);
        this.rollBackIfMispredicted(ghosts, commands, layout, spawnMissedTicks);
        this.stepTo(targetTick, commands, layout);
        this.restoreLiveInput();
        this.ghosts = undefined;
        this.component = undefined;
    }

    private begin(client: NetworkClient, ghosts: ClientGhosts, layout: ReplicationLayout): void {
        const world = this.group.world, resources = world.resources;
        const input = resources.getOrCreate(Input), inputLayout = client.inputCommandLayout;
        this.ghosts = ghosts;
        this.inputLayout = inputLayout;
        this.order.bind(input, resources.tryGet(InputMap));
        this.handleCount = input.actionCount;
        this.isLiveInputSaved = false;
        const settings = predictionCorrectionSettingsOf(world);
        this.smoothingMs = settings.correctionSmoothingMs;
        this.snapDistanceUnits = settings.correctionSnapDistanceUnits;
        if (this.slots.length < layout.slotCount) this.slots = new Float64Array(layout.slotCount);
        const inputSlotCount = inputLayout.componentLayout.slotCount;
        if (this.inputWire.length < inputSlotCount) {
            this.inputWire = new Float64Array(inputSlotCount);
            this.inputSlots = new Float64Array(inputSlotCount);
        }
    }

    private markReadyGhosts(ghosts: ClientGhosts): void {
        const predicted = ghosts.predictedGhosts, entities = this.group.world.entityManager;
        for (let i = 0; i < predicted.length; i++) {
            const ghost = predicted[i], root = ghost.root;
            ghost.prediction!.isReady = entities.exists(root) && entities.hasComponent(root, PredictedGhost);
        }
    }

    private recordNewSpawns(ghosts: ClientGhosts, layout: ReplicationLayout): boolean {
        const pending = ghosts.pendingSpawns;
        let isRecording = false, missedTicks = NO_SPAWN_MISSED_TICKS;
        for (let i = 0; i < pending.length; i++) {
            const ghost = pending[i], prediction = ghost.prediction!;
            if (!ghost.isAwaitingSpawnRecord || !prediction.isReady) continue;
            prediction.beginRecording(ghost.spawnTick);
            isRecording = true;
            if (this.simulatedTick > ghost.spawnTick) missedTicks = true;
        }
        if (!isRecording) return NO_SPAWN_MISSED_TICKS;
        const components = layout.components;
        for (let c = 0; c < components.length; c++) this.readEachOf(components[c], this.recordSpawnState);
        for (let i = 0; i < pending.length; i++) {
            const ghost = pending[i];
            if (ghost.prediction!.isReady) ghost.isAwaitingSpawnRecord = false;
        }
        return missedTicks;
    }

    private rollBackIfMispredicted(ghosts: ClientGhosts, commands: ClientInputCommands, layout: ReplicationLayout, mustRollBack: boolean): void {
        const predicted = ghosts.predictedGhosts, serverTick = ghosts.newestServerTick;
        const isNewSnapshot = serverTick !== this.checkedServerTick;
        this.checkedServerTick = serverTick;
        let rollBack = mustRollBack;
        for (let i = 0; i < predicted.length; i++) {
            const ghost = predicted[i], prediction = ghost.prediction!;
            if (!prediction.isReady || ghost.isPendingSpawn) continue;
            if (!prediction.hasHistory) {
                rollBack = true;
                continue;
            }
            if (!isNewSnapshot) continue;
            const predictedState = prediction.stateAt(serverTick);
            if (predictedState === undefined) {
                rollBack = true;
                continue;
            }
            if (!prediction.differsFrom(predictedState, ghost.wire, ghost.carried)) continue;
            this.mispredictionCount++;
            rollBack = true;
        }
        if (rollBack) this.rollBack(serverTick, commands, layout);
    }

    private rollBack(serverTick: number, commands: ClientInputCommands, layout: ReplicationLayout): void {
        const resimulateUntil = this.simulatedTick;
        this.readEach(this.positionType, this.capturePosition);
        this.restoreServerStates(layout);
        if (serverTick >= resimulateUntil) {
            this.simulatedTick = serverTick;
            this.record(serverTick, layout);
        } else {
            const fromTick = Math.max(serverTick, resimulateUntil - MAX_RESIMULATED_TICKS);
            this.restorePendingSpawns(fromTick, EVERY_PENDING_SPAWN, layout);
            this.record(fromTick, layout);
            for (let tick = fromTick + NEXT_TICK; tick <= resimulateUntil; tick++) {
                this.applySentInput(tick, commands);
                this.group.simulateTick(tick, RESIMULATING);
                this.restorePendingSpawns(tick, UNSPAWNED_PENDING_SPAWNS, layout);
                this.record(tick, layout);
                this.resimulatedTickCount++;
            }
        }
        this.corrections.stream(CORRECTION_ROWS, INCLUDING_DISABLED).consume(this.correctDrawnPosition);
    }

    private stepTo(targetTick: number, commands: ClientInputCommands, layout: ReplicationLayout): void {
        const firstTick = Math.max(this.simulatedTick + NEXT_TICK, targetTick - MAX_PREDICTED_STEPS_PER_UPDATE + NEXT_TICK);
        for (let tick = firstTick; tick <= targetTick; tick++) {
            if (tick < targetTick) this.applySentInput(tick, commands);
            else this.useLiveInput();
            this.group.simulateTick(tick, NOT_RESIMULATING);
            this.record(tick, layout);
        }
        if (targetTick > this.simulatedTick) this.simulatedTick = targetTick;
    }

    private record(tick: number, layout: ReplicationLayout): void {
        const predicted = this.ghosts!.predictedGhosts;
        for (let i = 0; i < predicted.length; i++) {
            const prediction = predicted[i].prediction!;
            if (prediction.isReady) prediction.beginRecording(tick);
        }
        const components = layout.components;
        for (let c = 0; c < components.length; c++) this.readEachOf(components[c], this.recordState);
    }

    private restoreServerStates(layout: ReplicationLayout): void {
        const components = layout.components;
        for (let c = 0; c < components.length; c++) this.writeEachOf(components[c], this.restoreServerState);
    }

    private restorePendingSpawns(tick: number, restoresEveryPendingSpawn: boolean, layout: ReplicationLayout): void {
        if (!this.hasPendingSpawnToRestore(tick, restoresEveryPendingSpawn)) return;
        this.restoreTick = tick;
        this.restoresEveryPendingSpawn = restoresEveryPendingSpawn;
        const components = layout.components;
        for (let c = 0; c < components.length; c++) this.writeEachOf(components[c], this.restorePendingSpawnState);
    }

    private hasPendingSpawnToRestore(tick: number, restoresEveryPendingSpawn: boolean): boolean {
        const pending = this.ghosts!.pendingSpawns;
        for (let i = 0; i < pending.length; i++) {
            const ghost = pending[i];
            if (ghost.prediction!.isReady && (restoresEveryPendingSpawn || ghost.spawnTick >= tick)) return true;
        }
        return false;
    }

    private applySentInput(tick: number, commands: ClientInputCommands): void {
        this.saveLiveInput();
        const inputLayout = this.inputLayout!;
        const sentTick = commands.sentInputTickAtOrBefore(tick);
        if (sentTick !== this.stagedInputTick || inputLayout !== this.stagedInputLayout) {
            const body = sentTick === NO_PREDICTED_TICK ? undefined : commands.sentInputCommandAt(sentTick);
            if (body === undefined) this.stage.clear();
            else this.stage.stage(this.reader, body, inputLayout);
            this.stagedInputTick = sentTick;
            this.stagedInputLayout = inputLayout;
        }
        this.writeEach(this.actionInputType, this.applyStagedActionInput);
        const components = inputLayout.components;
        for (let c = 0; c < components.length; c++) this.writeEachOf(components[c], this.applyStagedComponentInput);
    }

    private saveLiveInput(): void {
        if (this.isLiveInputSaved) return;
        this.isLiveInputSaved = true;
        this.readEach(this.actionInputType, this.saveLiveActionInput);
        const components = this.inputLayout!.components;
        for (let c = 0; c < components.length; c++) this.readEachOf(components[c], this.saveLiveComponentInput);
    }

    private restoreLiveInput(): void {
        if (!this.isLiveInputSaved) return;
        this.isLiveInputSaved = false;
        this.writeEach(this.actionInputType, this.restoreLiveActionInput);
        const components = this.inputLayout!.components;
        for (let c = 0; c < components.length; c++) this.writeEachOf(components[c], this.restoreLiveComponentInput);
    }

    private useLiveInput(): void {
        this.restoreLiveInput();
        const components = this.inputLayout!.components;
        for (let c = 0; c < components.length; c++) this.writeEachOf(components[c], this.quantizeLiveComponentInput);
    }

    private readyGhostOf(id: number): ClientGhost | undefined {
        const ghost = this.ghosts!.ghostWithId(id);
        return ghost !== undefined && ghost.isPredicted && ghost.prediction!.isReady ? ghost : undefined;
    }

    private readyPredictionOf(id: number): GhostPrediction | undefined {
        return this.readyGhostOf(id)?.prediction;
    }

    private streamOf(type: ComponentType<Component>): PredictedComponentStream {
        let stream = this.streams.get(type.id);
        if (stream === undefined) {
            stream = {
                query: new EntityQuery<[typeof NetworkId, typeof PredictedGhost, ComponentType<Component>]>(this.group, [NetworkId, PredictedGhost, type]),
                reading: {read: {id: NetworkId, component: type}},
                writing: {read: {id: NetworkId}, write: {component: type}},
            };
            this.streams.set(type.id, stream);
        }
        return stream;
    }

    private readEach(type: ComponentType<Component>, visit: ReadVisit): void {
        const stream = this.streamOf(type);
        stream.query.stream(stream.reading, INCLUDING_DISABLED).consume(visit);
    }

    private writeEach(type: ComponentType<Component>, visit: WriteVisit): void {
        const stream = this.streamOf(type);
        stream.query.stream(stream.writing, INCLUDING_DISABLED).consume(visit);
    }

    private readEachOf(component: ReplicatedComponentLayout, visit: ReadVisit): void {
        this.component = component;
        this.readEach(component.type, visit);
    }

    private writeEachOf(component: ReplicatedComponentLayout, visit: WriteVisit): void {
        this.component = component;
        this.writeEach(component.type, visit);
    }

    private readonly capturePosition = ({id, component}: PredictedComponentRow): void => {
        const prediction = this.readyPredictionOf(id.id);
        if (prediction === undefined || !prediction.hasHistory) return;
        const position = component as LocalPosition;
        prediction.capturePosition(position.x, position.y, position.z);
    };

    private readonly recordState = ({id, component}: PredictedComponentRow): void => {
        const prediction = this.readyPredictionOf(id.id);
        if (prediction === undefined) return;
        const layout = this.component!;
        readReplicatedComponentWire(layout, component as Component, prediction.recordingState);
        prediction.markRecorded(layout.index);
    };

    private readonly recordSpawnState = ({id, component}: PredictedComponentRow): void => {
        const ghost = this.readyGhostOf(id.id);
        if (ghost === undefined || !ghost.isAwaitingSpawnRecord) return;
        const layout = this.component!, prediction = ghost.prediction!;
        readReplicatedComponentWire(layout, component as Component, prediction.recordingState);
        prediction.markRecorded(layout.index);
    };

    private readonly restorePendingSpawnState = ({id, component}: PredictedComponentRow): WriteResult => {
        const ghost = this.readyGhostOf(id.id), layout = this.component!;
        if (ghost === undefined || !ghost.isPendingSpawn) return Unchanged;
        const spawnTick = ghost.spawnTick, tick = this.restoreTick;
        if (!this.restoresEveryPendingSpawn && spawnTick < tick) return Unchanged;
        const state = ghost.prediction!.stateAt(Math.max(tick, spawnTick));
        if (state === undefined) return Unchanged;
        wireToReplicatedSlots(layout, state, this.slots);
        writeReplicatedComponentSlots(layout, this.slots, layout.slotOffset, component as Component);
        return undefined;
    };

    private readonly restoreServerState = ({id, component}: PredictedComponentRow): WriteResult => {
        const ghost = this.readyGhostOf(id.id), layout = this.component!;
        if (ghost === undefined || !ghost.carries(layout.index)) return Unchanged;
        wireToReplicatedSlots(layout, ghost.wire, this.slots);
        writeReplicatedComponentSlots(layout, this.slots, layout.slotOffset, component as Component);
        return undefined;
    };

    private readonly applyStagedActionInput = ({id, component}: PredictedComponentRow): WriteResult => {
        const ghost = this.readyGhostOf(id.id);
        if (ghost === undefined) return Unchanged;
        const input = component as ActionInput, staged = this.stage.actionInputOf(ghost.id);
        const changed = staged === undefined ? clearActionInput(input) : writeStagedActionInput(staged, input, this.order, this.handleCount);
        return changed ? undefined : Unchanged;
    };

    private readonly applyStagedComponentInput = ({id, component}: PredictedComponentRow): WriteResult => {
        const ghost = this.readyGhostOf(id.id), layout = this.component!;
        if (ghost === undefined) return Unchanged;
        const staged = this.stage.componentInputOf(layout.index, ghost.id);
        if (staged === undefined) return Unchanged;
        writeStagedComponentInput(staged, layout, component as Component);
        return undefined;
    };

    private readonly saveLiveActionInput = ({id, component}: PredictedComponentRow): void => {
        this.readyPredictionOf(id.id)?.saveLiveActionInput(component as ActionInput);
    };

    private readonly restoreLiveActionInput = ({id, component}: PredictedComponentRow): WriteResult => {
        const prediction = this.readyPredictionOf(id.id);
        return prediction !== undefined && prediction.restoreLiveActionInput(component as ActionInput) ? undefined : Unchanged;
    };

    private readonly saveLiveComponentInput = ({id, component}: PredictedComponentRow): void => {
        const prediction = this.readyPredictionOf(id.id), layout = this.component!;
        if (prediction === undefined) return;
        readReplicatedComponentSlots(layout, component as Component, prediction.liveInputSlotsOf(this.inputLayout!.componentLayout.slotCount), layout.slotOffset);
    };

    private readonly restoreLiveComponentInput = ({id, component}: PredictedComponentRow): WriteResult => {
        const prediction = this.readyPredictionOf(id.id), layout = this.component!;
        if (prediction === undefined) return Unchanged;
        writeReplicatedComponentSlots(layout, prediction.liveInputSlotsOf(this.inputLayout!.componentLayout.slotCount), layout.slotOffset, component as Component);
        return undefined;
    };

    private readonly quantizeLiveComponentInput = ({id, component}: PredictedComponentRow): WriteResult => {
        if (this.readyGhostOf(id.id) === undefined) return Unchanged;
        const layout = this.component!, instance = component as Component;
        readReplicatedComponentWire(layout, instance, this.inputWire);
        wireToReplicatedSlots(layout, this.inputWire, this.inputSlots);
        writeReplicatedComponentSlots(layout, this.inputSlots, layout.slotOffset, instance);
        return undefined;
    };

    private readonly correctDrawnPosition = ({id, position, predicted}: CorrectionRow): WriteResult => {
        const prediction = this.readyPredictionOf(id.id);
        if (prediction === undefined || !prediction.hasCapturedPosition) return Unchanged;
        prediction.hasCapturedPosition = false;
        const errorX = prediction.capturedXUnits - position.x, errorY = prediction.capturedYUnits - position.y, errorZ = prediction.capturedZUnits - position.z;
        if (errorX === NO_UNITS && errorY === NO_UNITS && errorZ === NO_UNITS) return Unchanged;
        const left = predicted.correctionFractionLeft(this.smoothingMs);
        const x = predicted.correctionXUnits * left + errorX, y = predicted.correctionYUnits * left + errorY, z = predicted.correctionZUnits * left + errorZ;
        if (!(this.smoothingMs > NO_MS) || Math.hypot(x, y, z) > this.snapDistanceUnits) predicted.clearCorrection();
        else predicted.restartCorrection(x, y, z);
        return undefined;
    };
}

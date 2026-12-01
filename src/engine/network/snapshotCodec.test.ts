import {describe, expect, test} from "../testing/harness";
import {Component} from "../core";
import {ComponentType} from "../core/componentType";
import type {ComponentCtor} from "../core/component";
import {asFloat32Array, Vec3} from "../math/types/vec";
import {componentSchema} from "../scene/componentSchemaBuilder";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {registerEngineComponentSchemas} from "../scene/engineComponentSchemas";
import type {Int} from "../scene/fieldTypeAliases";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {MalformedNetworkMessageError} from "./networkMessages";
import {readReplicatedComponentWire, wireToReplicatedSlots} from "./replicatedFieldCodec";
import {replicationLayoutOf} from "./replicationLayout";
import type {ReplicatedComponentLayout, ReplicationLayout} from "./replicationLayout";
import {NO_PREDICTED_SPAWN_ORDINAL, NO_PREDICTED_SPAWN_TICK, SnapshotReader, SnapshotWriter} from "./snapshotCodec";

const SERVER_TICK = 0xfffffff0;
const SHIP_PATH = "prefabs/ship.prefab.json";
const ROCK_PATH = "prefabs/rock.prefab.json";
const SHIP_PREFAB = 0;
const ROCK_PREFAB = 1;
const DESPAWNED_IDS = [3, 900];
const SHIP_ID = 7;
const ROCK_ID = 300;
const SMALL_CAPACITY_BYTES = 4;
const SLOTS_LENGTH = 8;
const UNKNOWN_COMPONENT_INDEX = 9;
const STEP = 0.25;
const TICK_BYTES = [1, 0, 0, 0];
const EMPTY_SECTIONS_BEFORE_DELTAS = [0, 0, 0, 0];
const ONE_DELTA = 1;
const FIRST_GHOST_GAP = 1;
const CARRIED = 1;
const NOT_CARRIED = 0;
const RGB = 0x123456;
const OTHER_RGB = 0x654321;
const F32_ONE_AND_A_HALF = [0, 0, 0xc0, 0x3f];
const STRAY_SLOT_BIT = 3;
const STRAY_COMPONENT_BIT = 2;
const X_SLOT_MASK = 0b1;
const PROBE_CHANGED_MASK = 0b10;
const BOTH_CHANGED_MASK = 0b11;
const DELTA_ENTRY_OFFSET = TICK_BYTES.length + EMPTY_SECTIONS_BEFORE_DELTAS.length + 1;
const KEY_SERVER_TICK = 100;
const KEY_SPAWN_TICK = 97;
const KEY_ORDINAL = 2;
const PREFAB_INDEX_FACTOR = 2;
const KEY_FLAG = 1;
const ROCK_ID_VARUINT = [0xac, 0x02];
const SPAWN_SECTION_OFFSET = TICK_BYTES.length + 2;
const EARLY_SERVER_TICK = 1;
const TICKS_BEFORE_EARLY_SERVER_TICK = 5;

class Probe extends Component {
    public amount = 0;
    public stepped = 0;
    public count: Int = 0;
    public flag = false;
    public tint = 0;
    public readonly offset = Vec3.alloc();
}

interface ReadSnapshot {
    readonly tick: number;
    readonly prefabs: [number, string][];
    readonly despawned: number[];
    readonly spawned: [number, number][];
    readonly states: [number, string, number[]][];
}

function engineLayout(): ReplicationLayout {
    const registry = new ComponentSchemaRegistry();
    registerEngineComponentSchemas(registry);
    return replicationLayoutOf(registry);
}

function probeLayout(positionQuantizeStep?: number): ReplicationLayout {
    const registry = new ComponentSchemaRegistry();
    registerEngineComponentSchemas(registry);
    registry.register(componentSchema(Probe, "Probe")
        .number("amount").replicated()
        .number("stepped").replicated({quantizeStep: STEP})
        .integer("count").replicated()
        .boolean("flag").replicated()
        .rgb("tint").replicated()
        .vec3("offset").replicated({quantizeStep: STEP})
        .build());
    return replicationLayoutOf(registry, positionQuantizeStep);
}

function componentOf(layout: ReplicationLayout, ctor: ComponentCtor<Component>): ReplicatedComponentLayout {
    return layout.componentOf(ComponentType.of(ctor))!;
}

function writeSample(writer: SnapshotWriter, layout: ReplicationLayout): Uint8Array {
    const position = componentOf(layout, LocalPosition);
    const rotation = componentOf(layout, LocalRotation);
    writer.begin(SERVER_TICK);
    writer.prefabDefinitions(2);
    writer.prefabDefinition(SHIP_PREFAB, SHIP_PATH);
    writer.prefabDefinition(ROCK_PREFAB, ROCK_PATH);
    writer.despawnedGhosts(DESPAWNED_IDS.length);
    for (const id of DESPAWNED_IDS) writer.despawnedGhost(id);
    writer.spawnedGhosts(2);
    writer.spawnedGhost(SHIP_ID, SHIP_PREFAB);
    writer.spawnedGhost(ROCK_ID, ROCK_PREFAB);
    writer.fullStates(2);
    writer.fullState(SHIP_ID, 2);
    writer.componentState(position, new LocalPosition(1, 2, 3));
    writer.componentState(rotation, new LocalRotation(0, 0, 0, 1));
    writer.fullState(ROCK_ID, 1);
    const wire = new Float64Array(layout.slotCount);
    readReplicatedComponentWire(position, new LocalPosition(-4, 5.5, 0), wire);
    writer.componentStateFromWire(position, wire);
    writer.deltas(0);
    return writer.finish();
}

function readAll(body: Uint8Array, layout: ReplicationLayout): ReadSnapshot {
    const reader = new SnapshotReader();
    const tick = reader.begin(body);
    const prefabs: [number, string][] = [];
    for (let i = reader.prefabDefinitionCount(); i > 0; i--) {
        reader.readPrefabDefinition();
        prefabs.push([reader.prefabIndex, reader.prefabPath]);
    }
    const despawned: number[] = [];
    for (let i = reader.despawnedGhostCount(); i > 0; i--) despawned.push(reader.readDespawnedGhost());
    const spawned: [number, number][] = [];
    for (let i = reader.spawnedGhostCount(); i > 0; i--) {
        reader.readSpawnedGhost();
        spawned.push([reader.ghostId, reader.prefabIndex]);
    }
    const states: [number, string, number[]][] = [];
    const slots = new Float64Array(SLOTS_LENGTH);
    for (let i = reader.fullStateCount(); i > 0; i--) {
        for (let c = reader.readFullState(); c > 0; c--) {
            const component = reader.readComponentLayout(layout);
            reader.readComponentSlots(component, slots, 0);
            states.push([reader.ghostId, component.schema.name, Array.from(slots.subarray(0, component.slotCount))]);
        }
    }
    expect(reader.deltaCount()).toBe(0);
    reader.finish();
    return {tick, prefabs, despawned, spawned, states};
}

function probeWith(amount: number, stepped: number, count: number, flag: boolean, tint: number, offset: readonly number[]): Probe {
    const probe = new Probe();
    probe.amount = amount;
    probe.stepped = stepped;
    probe.count = count;
    probe.flag = flag;
    probe.tint = tint;
    asFloat32Array(probe.offset).set(offset);
    return probe;
}

function wireOf(layout: ReplicationLayout, probe: Probe, position: LocalPosition): Float64Array {
    const wire = new Float64Array(layout.slotCount);
    readReplicatedComponentWire(componentOf(layout, Probe), probe, wire);
    readReplicatedComponentWire(componentOf(layout, LocalPosition), position, wire);
    return wire;
}

function carriedOf(layout: ReplicationLayout, ...ctors: ComponentCtor<Component>[]): Uint8Array {
    const carried = new Uint8Array(layout.components.length).fill(NOT_CARRIED);
    for (const ctor of ctors) carried[componentOf(layout, ctor).index] = CARRIED;
    return carried;
}

function deltaBody(ghostId: number, layout: ReplicationLayout, carried: Uint8Array, current: Float64Array, baseline: Float64Array): Uint8Array {
    const writer = new SnapshotWriter();
    writer.begin(1);
    writer.prefabDefinitions(0);
    writer.despawnedGhosts(0);
    writer.spawnedGhosts(0);
    writer.fullStates(0);
    writer.deltas(1);
    writer.ghostDelta(ghostId, layout, carried, current, baseline);
    return writer.finish().slice();
}

function appliedDelta(body: Uint8Array, layout: ReplicationLayout, carried: Uint8Array, baseline: Float64Array): {id: number, wire: Float64Array} {
    const reader = new SnapshotReader();
    reader.begin(body);
    expect([reader.prefabDefinitionCount(), reader.despawnedGhostCount(), reader.spawnedGhostCount(), reader.fullStateCount(), reader.deltaCount()]).toEqual([0, 0, 0, 0, ONE_DELTA]);
    const id = reader.readDeltaGhostId();
    const wire = baseline.slice();
    reader.readGhostDelta(layout, carried, wire);
    reader.finish();
    return {id, wire};
}

function rawDeltaBody(...deltaBytes: number[]): Uint8Array {
    return new Uint8Array([...TICK_BYTES, ...EMPTY_SECTIONS_BEFORE_DELTAS, ONE_DELTA, FIRST_GHOST_GAP, ...deltaBytes]);
}

function malformedMessageOf(action: () => unknown): string {
    try {
        action();
    } catch (error) {
        expect(error instanceof MalformedNetworkMessageError).toBe(true);
        return (error as Error).message;
    }
    return "(no error)";
}

describe("snapshot codec", () => {
    test("a snapshot body survives a write and read, full states written from an instance or from wire values alike", () => {
        const layout = engineLayout();
        expect(readAll(writeSample(new SnapshotWriter(), layout), layout)).toEqual({
            tick: SERVER_TICK,
            prefabs: [[SHIP_PREFAB, SHIP_PATH], [ROCK_PREFAB, ROCK_PATH]],
            despawned: DESPAWNED_IDS,
            spawned: [[SHIP_ID, SHIP_PREFAB], [ROCK_ID, ROCK_PREFAB]],
            states: [
                [SHIP_ID, "LocalPosition", [1, 2, 3]],
                [SHIP_ID, "LocalRotation", [0, 0, 0, 1]],
                [ROCK_ID, "LocalPosition", [-4, 5.5, 0]],
            ],
        });
    });

    test("one writer is reused across snapshots and grows past its first capacity", () => {
        const layout = engineLayout();
        const writer = new SnapshotWriter(SMALL_CAPACITY_BYTES);
        const first = writeSample(writer, layout).slice();
        expect(writer.capacity > SMALL_CAPACITY_BYTES).toBe(true);
        const grown = writer.capacity;
        const second = writeSample(writer, layout);
        expect(Array.from(second)).toEqual(Array.from(first));
        expect(writer.capacity).toBe(grown);
    });

    test("components decode straight into an instance too", () => {
        const layout = engineLayout();
        const reader = new SnapshotReader();
        reader.begin(writeSample(new SnapshotWriter(), layout));
        for (let i = reader.prefabDefinitionCount(); i > 0; i--) reader.readPrefabDefinition();
        for (let i = reader.despawnedGhostCount(); i > 0; i--) reader.readDespawnedGhost();
        for (let i = reader.spawnedGhostCount(); i > 0; i--) reader.readSpawnedGhost();
        expect(reader.fullStateCount()).toBe(2);
        expect(reader.readFullState()).toBe(2);
        expect(reader.ghostId).toBe(SHIP_ID);
        const position = new LocalPosition();
        reader.readComponent(reader.readComponentLayout(layout), position);
        expect([position.x, position.y, position.z]).toEqual([1, 2, 3]);
    });

    test("an empty snapshot is the tick and five zero counts", () => {
        const writer = new SnapshotWriter();
        writer.begin(1);
        writer.prefabDefinitions(0);
        writer.despawnedGhosts(0);
        writer.spawnedGhosts(0);
        writer.fullStates(0);
        writer.deltas(0);
        expect(Array.from(writer.finish())).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 0]);
    });

    test("ghost ids in the state sections are written as gaps from the previous id and must increase", () => {
        const layout = engineLayout();
        const writer = new SnapshotWriter();
        writer.begin(1);
        writer.prefabDefinitions(0);
        writer.despawnedGhosts(0);
        writer.spawnedGhosts(0);
        writer.fullStates(2);
        writer.fullState(SHIP_ID, 0);
        expect(() => writer.fullState(SHIP_ID, 0)).toThrow(`SnapshotWriter: fullState(${SHIP_ID}) after ghost ${SHIP_ID}; ghost ids must increase within a section`);
        writer.fullState(ROCK_ID, 0);
        writer.deltas(1);
        const carried = carriedOf(layout, LocalPosition), unchanged = new Float64Array(layout.slotCount);
        writer.ghostDelta(SHIP_ID, layout, carried, unchanged, unchanged);
        const body = Array.from(writer.finish());
        expect(body.slice(TICK_BYTES.length + 3)).toEqual([2, SHIP_ID, 0, 0xa5, 0x02, 0, 1, SHIP_ID, 0]);
    });

    test("a spawn record carries a predicted spawn key as a flag bit under the prefab index, then the ticks before the snapshot's tick and the ordinal", () => {
        const writer = new SnapshotWriter();
        writer.begin(KEY_SERVER_TICK);
        writer.prefabDefinitions(0);
        writer.despawnedGhosts(0);
        writer.spawnedGhosts(2);
        writer.spawnedGhost(SHIP_ID, ROCK_PREFAB);
        writer.spawnedPredictedGhost(ROCK_ID, ROCK_PREFAB, KEY_SPAWN_TICK, KEY_ORDINAL);
        writer.fullStates(0);
        writer.deltas(0);
        const body = writer.finish();
        expect(Array.from(body.subarray(SPAWN_SECTION_OFFSET))).toEqual([
            2, SHIP_ID, ROCK_PREFAB * PREFAB_INDEX_FACTOR,
            ...ROCK_ID_VARUINT, ROCK_PREFAB * PREFAB_INDEX_FACTOR + KEY_FLAG, KEY_SERVER_TICK - KEY_SPAWN_TICK, KEY_ORDINAL,
            0, 0,
        ]);
        const reader = new SnapshotReader();
        reader.begin(body);
        reader.prefabDefinitionCount();
        reader.despawnedGhostCount();
        const spawned: [number, number, boolean, number, number][] = [];
        for (let i = reader.spawnedGhostCount(); i > 0; i--) {
            reader.readSpawnedGhost();
            spawned.push([reader.ghostId, reader.prefabIndex, reader.hasPredictedSpawnKey, reader.predictedSpawnTick, reader.predictedSpawnOrdinal]);
        }
        expect(spawned).toEqual([
            [SHIP_ID, ROCK_PREFAB, false, NO_PREDICTED_SPAWN_TICK, NO_PREDICTED_SPAWN_ORDINAL],
            [ROCK_ID, ROCK_PREFAB, true, KEY_SPAWN_TICK, KEY_ORDINAL],
        ]);
    });

    test("a predicted spawn after the snapshot's tick cannot be written, and one before tick 0 is malformed", () => {
        const writer = new SnapshotWriter();
        writer.begin(EARLY_SERVER_TICK);
        writer.prefabDefinitions(0);
        writer.despawnedGhosts(0);
        writer.spawnedGhosts(1);
        expect(() => writer.spawnedPredictedGhost(SHIP_ID, SHIP_PREFAB, EARLY_SERVER_TICK + 1, KEY_ORDINAL)).toThrow(RangeError);
        writer.spawnedGhost(SHIP_ID, SHIP_PREFAB);
        writer.fullStates(0);
        writer.deltas(0);
        const body = new Uint8Array([EARLY_SERVER_TICK, 0, 0, 0, 0, 0, 1, SHIP_ID, SHIP_PREFAB * PREFAB_INDEX_FACTOR + KEY_FLAG, TICKS_BEFORE_EARLY_SERVER_TICK, KEY_ORDINAL, 0, 0]);
        const reader = new SnapshotReader();
        reader.begin(body);
        reader.prefabDefinitionCount();
        reader.despawnedGhostCount();
        reader.spawnedGhostCount();
        expect(() => reader.readSpawnedGhost()).toThrow(`a ${body.length}-byte Snapshot spawns ghost ${SHIP_ID} with a predicted spawn ${TICKS_BEFORE_EARLY_SERVER_TICK} ticks before server tick ${EARLY_SERVER_TICK}`);
    });

    test("writing out of order, or fewer items than counted, throws", () => {
        const writer = new SnapshotWriter();
        expect(() => writer.prefabDefinitions(0)).toThrow("SnapshotWriter: prefabDefinitions() called after idle()");
        writer.begin(1);
        expect(() => writer.despawnedGhosts(0)).toThrow("SnapshotWriter: despawnedGhosts() called after begin()");
        writer.prefabDefinitions(1);
        expect(() => writer.despawnedGhosts(0)).toThrow("with 1 items and 0 components still owed");
        writer.prefabDefinition(SHIP_PREFAB, SHIP_PATH);
        expect(() => writer.prefabDefinition(ROCK_PREFAB, ROCK_PATH)).toThrow("SnapshotWriter: prefabDefinition() called after prefabDefinitions() with 0 items");
        writer.despawnedGhosts(0);
        writer.spawnedGhosts(0);
        expect(() => writer.deltas(0)).toThrow("SnapshotWriter: deltas() called after spawnedGhosts()");
        writer.fullStates(1);
        writer.fullState(SHIP_ID, 1);
        expect(() => writer.deltas(0)).toThrow("with 0 items and 1 components still owed");
        writer.componentState(componentOf(engineLayout(), LocalPosition), new LocalPosition());
        expect(() => writer.finish()).toThrow("SnapshotWriter: finish() called after fullStates()");
    });

    test("a component index outside the layout, truncation and trailing bytes are malformed", () => {
        const layout = engineLayout();
        const reader = new SnapshotReader();
        reader.begin(new Uint8Array([1, 0, 0, 0, UNKNOWN_COMPONENT_INDEX]));
        expect(() => reader.readComponentLayout(layout)).toThrow(`a 5-byte Snapshot names component index ${UNKNOWN_COMPONENT_INDEX}, but the layout has ${layout.components.length} replicated components`);
        const body = writeSample(new SnapshotWriter(), layout);
        expect(() => readAll(body.subarray(0, body.length - 1), layout)).toThrow(MalformedNetworkMessageError);
        const trailing = new Uint8Array(body.length + 1);
        trailing.set(body);
        expect(() => readAll(trailing, layout)).toThrow(`a ${trailing.length}-byte Snapshot has 1 trailing bytes`);
    });
});

describe("snapshot deltas", () => {
    test("a two-component delta, with a vector slot and a whole component unchanged, applied to the baseline gives the current values", () => {
        const layout = probeLayout();
        const carried = carriedOf(layout, LocalPosition, Probe);
        const baseline = wireOf(layout, probeWith(1, 0.5, -3, false, RGB, [1, 2, 3]), new LocalPosition(4, 5, 6));
        const current = wireOf(layout, probeWith(1.5, 1, 7, true, OTHER_RGB, [1, 2.25, 3]), new LocalPosition(4.5, 5, 6));
        const {id, wire} = appliedDelta(deltaBody(SHIP_ID, layout, carried, current, baseline), layout, carried, baseline);
        expect(id).toBe(SHIP_ID);
        expect(Array.from(wire)).toEqual(Array.from(current));
        const values = new Float64Array(layout.slotCount);
        const probe = componentOf(layout, Probe);
        wireToReplicatedSlots(probe, wire, values);
        expect(Array.from(values.subarray(probe.slotOffset, probe.slotOffset + probe.slotCount))).toEqual([1.5, 1, 7, 1, OTHER_RGB, 1, 2.25, 3]);
        const unchangedProbe = wireOf(layout, probeWith(1, 0.5, -3, false, RGB, [1, 2, 3]), new LocalPosition(4.5, 5, 6));
        const positionOnlyChange = appliedDelta(deltaBody(SHIP_ID, layout, carried, unchangedProbe, baseline), layout, carried, baseline);
        expect(Array.from(positionOnlyChange.wire)).toEqual(Array.from(unchangedProbe));
    });

    test("a one-component delta, quantized, with some vector slots unchanged, applied to the baseline gives the current values", () => {
        const layout = probeLayout(STEP);
        const positionOnly = carriedOf(layout, LocalPosition);
        const baseline = wireOf(layout, new Probe(), new LocalPosition(4, 5, 6));
        const current = wireOf(layout, new Probe(), new LocalPosition(4.5, 5, 5.75));
        const body = deltaBody(SHIP_ID, layout, positionOnly, current, baseline);
        expect(Array.from(body.subarray(DELTA_ENTRY_OFFSET))).toEqual([SHIP_ID, 0b101, 4, 1]);
        const {wire} = appliedDelta(body, layout, positionOnly, baseline);
        expect(Array.from(wire)).toEqual(Array.from(current));
        const values = new Float64Array(layout.slotCount);
        const position = componentOf(layout, LocalPosition);
        wireToReplicatedSlots(position, wire, values);
        expect(Array.from(values.subarray(position.slotOffset, position.slotOffset + position.slotCount))).toEqual([4.5, 5, 5.75]);
    });

    test("byte layout with several components: id gap, component mask over the carried components, a slot mask, then steps and integers as zigzag differences and the rest raw", () => {
        const layout = probeLayout();
        const carried = carriedOf(layout, LocalPosition, Probe);
        const baseline = wireOf(layout, probeWith(1, 0.5, -3, false, RGB, [1, 2, 3]), new LocalPosition(4, 5, 6));
        const current = wireOf(layout, probeWith(1.5, 1, 7, true, OTHER_RGB, [1, 2.25, 3]), new LocalPosition(4, 5, 6));
        expect(Array.from(deltaBody(SHIP_ID, layout, carried, current, baseline).subarray(DELTA_ENTRY_OFFSET))).toEqual([
            SHIP_ID,
            PROBE_CHANGED_MASK,
            0b01011111,
            ...F32_ONE_AND_A_HALF,
            4,
            20,
            1,
            0x65, 0x43, 0x21,
            2,
        ]);
        const moved = wireOf(layout, probeWith(1, 0.5, -2, false, RGB, [1, 2, 3]), new LocalPosition(4, 5, 7));
        expect(Array.from(deltaBody(SHIP_ID, layout, carried, moved, baseline).subarray(DELTA_ENTRY_OFFSET)))
            .toEqual([SHIP_ID, BOTH_CHANGED_MASK, 0b100, 0, 0, 0xe0, 0x40, 0b100, 2]);
    });

    test("a ghost carrying one component has no component mask: its slot mask comes first, and an unchanged slot costs nothing", () => {
        const layout = probeLayout();
        const positionOnly = carriedOf(layout, LocalPosition);
        const unmoved = wireOf(layout, new Probe(), new LocalPosition(4, 5, 6));
        const moved = wireOf(layout, new Probe(), new LocalPosition(4, 5, 7));
        expect(Array.from(deltaBody(SHIP_ID, layout, positionOnly, moved, unmoved).subarray(DELTA_ENTRY_OFFSET))).toEqual([SHIP_ID, 0b100, 0, 0, 0xe0, 0x40]);
        const probeOnly = carriedOf(layout, Probe);
        const before = wireOf(layout, probeWith(1, 0.5, -3, false, RGB, [1, 2, 3]), new LocalPosition());
        const after = wireOf(layout, probeWith(1, 0.5, -2, false, RGB, [1, 2, 3]), new LocalPosition());
        expect(Array.from(deltaBody(SHIP_ID, layout, probeOnly, after, before).subarray(DELTA_ENTRY_OFFSET))).toEqual([SHIP_ID, 0b100, 2]);
    });

    test("a delta that sets a slot bit past the component's slots, a component bit past the carried components, or is truncated, is malformed", () => {
        const layout = probeLayout();
        const positionOnly = carriedOf(layout, LocalPosition);
        const positionAndProbe = carriedOf(layout, LocalPosition, Probe);
        const reader = new SnapshotReader();
        const apply = (body: Uint8Array, carried: Uint8Array) => () => {
            reader.begin(body);
            expect([reader.prefabDefinitionCount(), reader.despawnedGhostCount(), reader.spawnedGhostCount(), reader.fullStateCount(), reader.deltaCount()])
                .toEqual([...EMPTY_SECTIONS_BEFORE_DELTAS, ONE_DELTA]);
            reader.readDeltaGhostId();
            reader.readGhostDelta(layout, carried, new Float64Array(layout.slotCount));
            reader.finish();
        };
        const straySlot = rawDeltaBody(1 << STRAY_SLOT_BIT);
        expect(malformedMessageOf(apply(straySlot, positionOnly)))
            .toBe(`a ${straySlot.length}-byte Snapshot sets slot bit ${STRAY_SLOT_BIT} in a delta for LocalPosition, which has 3 replicated slots`);
        const strayComponent = rawDeltaBody(1 << STRAY_COMPONENT_BIT);
        expect(malformedMessageOf(apply(strayComponent, positionAndProbe)))
            .toBe(`a ${strayComponent.length}-byte Snapshot sets component bit ${STRAY_COMPONENT_BIT} in the delta for ghost ${FIRST_GHOST_GAP}, which carries 2 replicated components`);
        const truncated = rawDeltaBody(X_SLOT_MASK, 0, 0);
        expect(malformedMessageOf(apply(truncated, positionOnly))).toBe(`a ${truncated.length}-byte Snapshot is truncated at byte ${truncated.length - 2}`);
    });
});

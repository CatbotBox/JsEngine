import {describe, expect, test} from "../testing/harness";
import {ComponentType} from "../core/componentType";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {registerEngineComponentSchemas} from "../scene/engineComponentSchemas";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {MalformedNetworkMessageError} from "./networkMessages";
import {replicationLayoutOf} from "./replicationLayout";
import type {ReplicationLayout} from "./replicationLayout";
import {SnapshotReader, SnapshotWriter} from "./snapshotCodec";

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

function writeSample(writer: SnapshotWriter, layout: ReplicationLayout): Uint8Array {
    const position = layout.componentOf(ComponentType.of(LocalPosition))!;
    const rotation = layout.componentOf(ComponentType.of(LocalRotation))!;
    writer.begin(SERVER_TICK);
    writer.prefabDefinitions(2);
    writer.prefabDefinition(SHIP_PREFAB, SHIP_PATH);
    writer.prefabDefinition(ROCK_PREFAB, ROCK_PATH);
    writer.despawnedGhosts(DESPAWNED_IDS.length);
    for (const id of DESPAWNED_IDS) writer.despawnedGhost(id);
    writer.spawnedGhosts(2);
    writer.spawnedGhost(SHIP_ID, SHIP_PREFAB);
    writer.spawnedGhost(ROCK_ID, ROCK_PREFAB);
    writer.ghostStates(2);
    writer.ghostState(SHIP_ID, 2);
    writer.componentState(position, new LocalPosition(1, 2, 3));
    writer.componentState(rotation, new LocalRotation(0, 0, 0, 1));
    writer.ghostState(ROCK_ID, 1);
    writer.componentState(position, new LocalPosition(-4, 5.5, 0));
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
    for (let i = reader.ghostStateCount(); i > 0; i--) {
        for (let c = reader.readGhostState(); c > 0; c--) {
            const component = reader.readComponentLayout(layout);
            reader.readComponentSlots(component, slots, 0);
            states.push([reader.ghostId, component.schema.name, Array.from(slots.subarray(0, component.slotCount))]);
        }
    }
    reader.finish();
    return {tick, prefabs, despawned, spawned, states};
}

describe("snapshot codec", () => {
    test("a snapshot body survives a write and read", () => {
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
        expect(reader.ghostStateCount()).toBe(2);
        expect(reader.readGhostState()).toBe(2);
        const position = new LocalPosition();
        reader.readComponent(reader.readComponentLayout(layout), position);
        expect([position.x, position.y, position.z]).toEqual([1, 2, 3]);
    });

    test("an empty snapshot is the tick and four zero counts", () => {
        const writer = new SnapshotWriter();
        writer.begin(1);
        writer.prefabDefinitions(0);
        writer.despawnedGhosts(0);
        writer.spawnedGhosts(0);
        writer.ghostStates(0);
        expect(Array.from(writer.finish())).toEqual([1, 0, 0, 0, 0, 0, 0, 0]);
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
        writer.ghostStates(1);
        writer.ghostState(SHIP_ID, 1);
        expect(() => writer.finish()).toThrow("with 0 items and 1 components still owed");
    });

    test("a component index outside the layout, truncation and trailing bytes are malformed", () => {
        const layout = engineLayout();
        const reader = new SnapshotReader();
        reader.begin(new Uint8Array([1, 0, 0, 0, UNKNOWN_COMPONENT_INDEX]));
        expect(() => reader.readComponentLayout(layout)).toThrow(`a 5-byte Snapshot names component index ${UNKNOWN_COMPONENT_INDEX}, but the layout has 3 replicated components`);
        const body = writeSample(new SnapshotWriter(), layout);
        expect(() => readAll(body.subarray(0, body.length - 1), layout)).toThrow(MalformedNetworkMessageError);
        const trailing = new Uint8Array(body.length + 1);
        trailing.set(body);
        expect(() => readAll(trailing, layout)).toThrow(`a ${trailing.length}-byte Snapshot has 1 trailing bytes`);
    });
});

import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import {Component} from "../../../engine/core";
import type {Entity} from "../../../engine/core";
import {NULL_ENTITY} from "../../../engine/core/entity";
import {componentSchema, parseSceneDocument, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../../../engine/scene";
import type {SceneDocument, SceneEntityRecord} from "../../../engine/scene";
import type {EditorEntitySummary, EditorRecordId, EditorRecordRef} from "../../editorProtocol";
import {ask, byName, disposeEditorWorlds, editorWorld} from "./editorServiceTestHarness";
import type {Harnessed} from "./editorServiceTestHarness";

const LEVEL_PATH = "scenes/level.scene.json";
const OTHER_PATH = "scenes/other.scene.json";
const SCENE_TEXT_INDENT_SPACES = 2;
const ROBOT_PREFAB = "prefabs/robot.prefab.json";

class Pointer extends Component {
    public static readonly schema = componentSchema(Pointer, "Pointer").entity("target").build();

    public target: Entity = NULL_ENTITY;
}

function sceneText(entities: readonly SceneEntityRecord[]): string {
    return JSON.stringify({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities}, null, SCENE_TEXT_INDENT_SPACES);
}

const LEVEL_TEXT = sceneText([
    {id: 2, name: "Level", enabled: true, components: {LocalPosition: {xyz: [0, 0, 0]}}},
    {id: 5, name: "Door", enabled: true, components: {LocalPosition: {xyz: [1, 0, 0]}, Parent: {entity: 2}}},
    {id: 7, name: "Key", enabled: true, components: {LocalPosition: {xyz: [2, 0, 0]}, Parent: {entity: 2}}},
    {id: 9, name: "Lock", enabled: true, components: {LocalPosition: {xyz: [3, 0, 0]}, Pointer: {target: 7}}},
]);

const OTHER_TEXT = sceneText([
    {id: 2, name: "Elsewhere", enabled: true, components: {LocalPosition: {xyz: [0, 0, 0]}}},
    {id: 5, name: "Sign", enabled: true, components: {LocalPosition: {xyz: [1, 0, 0]}}},
]);

const ROBOT_TEXT = sceneText([
    {id: 3, name: "Robot", enabled: true, components: {LocalPosition: {xyz: [0, 0, 0]}}},
    {id: 8, name: "Arm", enabled: true, components: {LocalPosition: {xyz: [1, 0, 0]}, Parent: {entity: 3}}},
]);

afterEach(disposeEditorWorlds);

function pointerWorld(): Harnessed {
    return editorWorld(undefined, {register: registry => registry.registerComponentClass(Pointer)});
}

async function listed(harnessed: Harnessed): Promise<readonly EditorEntitySummary[]> {
    return (await ask(harnessed, {op: "listEntities"})).entities;
}

async function named(harnessed: Harnessed, name: string): Promise<Entity> {
    return byName(await listed(harnessed), name)!.entity;
}

async function recordIdsByName(harnessed: Harnessed): Promise<[string | null, number | null][]> {
    return (await listed(harnessed)).map(summary => [summary.name, summary.recordId]);
}

function recordNamed(document: SceneDocument, name: string): SceneEntityRecord {
    return document.entities.find(record => record.name === name)!;
}

async function savedLevel(harnessed: Harnessed): Promise<string> {
    return (await ask(harnessed, {op: "saveScene"})).sceneText;
}

function recordIdsOf(records: readonly (EditorRecordRef | null)[]): EditorRecordId[] {
    return records.map(record => record === null ? null : record.recordId);
}

describe("stable record ids", () => {
    test("a scene file saves back to the same text, its ids are listed and inspected, and saving again changes nothing", async () => {
        const harnessed = pointerWorld();
        await ask(harnessed, {op: "loadScene", sceneText: LEVEL_TEXT, path: LEVEL_PATH});
        expect(await recordIdsByName(harnessed)).toEqual([["Level", 2], ["Door", 5], ["Key", 7], ["Lock", 9]]);
        expect((await ask(harnessed, {op: "getEntity", entity: await named(harnessed, "Key")})).recordId).toBe(7);
        expect(await savedLevel(harnessed)).toBe(LEVEL_TEXT);
        await ask(harnessed, {op: "loadScene", sceneText: await savedLevel(harnessed), path: LEVEL_PATH});
        expect(await savedLevel(harnessed)).toBe(LEVEL_TEXT);
    });

    test("deleting an entity keeps every other id, a created entity takes the highest id + 1, and references stay valid", async () => {
        const harnessed = pointerWorld();
        await ask(harnessed, {op: "loadScene", sceneText: LEVEL_TEXT, path: LEVEL_PATH});
        await ask(harnessed, {op: "destroyEntity", entity: await named(harnessed, "Door")});
        const added = await ask(harnessed, {op: "createEntity", name: "Added"});
        expect(added.recordId).toBe(10);
        const child = await ask(harnessed, {op: "createEntity", name: "Child", parent: await named(harnessed, "Level")});
        expect(child.recordId).toBe(11);

        const saved = parseSceneDocument(await savedLevel(harnessed));
        expect(saved.entities.map(record => [record.name, record.id])).toEqual([["Level", 2], ["Key", 7], ["Lock", 9], ["Added", 10], ["Child", 11]]);
        expect(recordNamed(saved, "Key").components.Parent).toEqual({entity: 2});
        expect(recordNamed(saved, "Child").components.Parent).toEqual({entity: 2});
        expect(recordNamed(saved, "Lock").components.Pointer).toEqual({target: 7});

        await ask(harnessed, {op: "loadScene", sceneText: JSON.stringify(saved), path: LEVEL_PATH});
        const lock = await ask(harnessed, {op: "getEntity", entity: await named(harnessed, "Lock")});
        expect(lock.components.find(component => component.typeName === "Pointer")?.fields.target).toBe(await named(harnessed, "Key"));
        expect(await recordIdsByName(harnessed)).toEqual([["Level", 2], ["Key", 7], ["Lock", 9], ["Added", 10], ["Child", 11]]);
    });

    test("the id of a deleted newest entity is never given again: not in this session, after saving and loading, or in a world that takes over the scene", async () => {
        const harnessed = pointerWorld();
        await ask(harnessed, {op: "loadScene", sceneText: LEVEL_TEXT, path: LEVEL_PATH});
        await ask(harnessed, {op: "destroyEntity", entity: await named(harnessed, "Lock")});
        const savedText = await savedLevel(harnessed);
        expect(parseSceneDocument(savedText).nextEntityId).toBe(10);

        const loaded = pointerWorld();
        await ask(loaded, {op: "loadScene", sceneText: savedText, path: LEVEL_PATH});
        expect(await savedLevel(loaded)).toBe(savedText);
        expect((await ask(loaded, {op: "createEntity", name: "After loading"})).recordId).toBe(10);
        expect(parseSceneDocument(await savedLevel(loaded)).nextEntityId).toBeUndefined();

        const exported = await ask(harnessed, {op: "exportSnapshot"});
        const successor = pointerWorld();
        await ask(successor, {op: "importSnapshot", documentText: exported.documentText, mode: exported.mode, recordIds: recordIdsOf(exported.records), nextRecordIds: exported.nextRecordIds});
        expect((await ask(successor, {op: "createEntity", name: "In the next world"})).recordId).toBe(10);

        expect((await ask(harnessed, {op: "createEntity", name: "Here"})).recordId).toBe(10);
    });

    test("an entity that moves to another scene leaves its id unused in the scene it came from", async () => {
        const harnessed = pointerWorld();
        const level = (await ask(harnessed, {op: "loadScene", sceneText: LEVEL_TEXT, path: LEVEL_PATH})).sceneId;
        await ask(harnessed, {op: "loadScene", sceneText: OTHER_TEXT, path: OTHER_PATH, additive: true});
        await ask(harnessed, {op: "setParent", entity: await named(harnessed, "Lock"), parent: await named(harnessed, "Sign")});
        await listed(harnessed);
        const {sceneText} = await ask(harnessed, {op: "saveScene", scene: {id: level, path: LEVEL_PATH}});
        expect(parseSceneDocument(sceneText).nextEntityId).toBe(10);
    });

    test("an entity the game destroys during play comes back with its id when play stops", async () => {
        const harnessed = pointerWorld();
        await ask(harnessed, {op: "loadScene", sceneText: LEVEL_TEXT, path: LEVEL_PATH});
        const door = await named(harnessed, "Door");
        await ask(harnessed, {op: "setMode", mode: "play"});
        harnessed.world.entityManager.destroyEntity(door);
        harnessed.world.entityManager.createEntity("Spawned");
        expect(byName(await listed(harnessed), "Spawned")?.recordId).toBe(null);
        await ask(harnessed, {op: "setMode", mode: "edit"});
        expect(await recordIdsByName(harnessed)).toEqual([["Level", 2], ["Key", 7], ["Lock", 9], ["Door", 5]]);
        expect(parseSceneDocument(await savedLevel(harnessed)).entities.map(record => record.id).sort()).toEqual([2, 5, 7, 9]);
    });

    test("an undone delete gets its record ids back, and an id another entity now holds is replaced by a fresh one", async () => {
        const harnessed = pointerWorld();
        await ask(harnessed, {op: "loadScene", sceneText: LEVEL_TEXT, path: LEVEL_PATH});
        const level = await named(harnessed, "Level");
        const serialized = await ask(harnessed, {op: "serializeEntities", entities: [await named(harnessed, "Door")]});
        expect(serialized.recordIds).toEqual([5]);
        expect(parseSceneDocument(serialized.documentText).entities.map(record => record.id)).toEqual([1]);
        await ask(harnessed, {op: "destroyEntity", entity: await named(harnessed, "Door")});

        const restored = await ask(harnessed, {op: "instantiateEntities", documentText: serialized.documentText, parent: level, siblingIndex: 0, recordIds: serialized.recordIds});
        expect(restored.recordIds).toEqual([5]);
        const twice = await ask(harnessed, {op: "instantiateEntities", documentText: serialized.documentText, parent: level, recordIds: serialized.recordIds});
        expect(twice.recordIds).toEqual([10]);
        const pasted = await ask(harnessed, {op: "instantiateEntities", documentText: serialized.documentText, parent: level});
        expect(pasted.recordIds).toEqual([11]);
        expect(recordNamed(parseSceneDocument(await savedLevel(harnessed)), "Door").id).toBe(5);
    });

    test("a snapshot imported into another world with its record ids keeps every id", async () => {
        const source = pointerWorld();
        await ask(source, {op: "loadScene", sceneText: LEVEL_TEXT, path: LEVEL_PATH});
        await ask(source, {op: "destroyEntity", entity: await named(source, "Door")});
        await ask(source, {op: "createEntity", name: "Added"});
        const exported = await ask(source, {op: "exportSnapshot"});
        expect(recordIdsOf(exported.records)).toEqual([2, 7, 9, 10]);

        const target = pointerWorld();
        const imported = await ask(target, {op: "importSnapshot", documentText: exported.documentText, mode: exported.mode, recordIds: recordIdsOf(exported.records)});
        expect(imported.records).toEqual(exported.records);
        expect(await recordIdsByName(target)).toEqual(await recordIdsByName(source));
        expect(await savedLevel(target)).toBe(await savedLevel(source));
    });

    test("a snapshot taken during play carries the edit snapshot's ids, so stopping after the import restores them", async () => {
        const source = pointerWorld();
        await ask(source, {op: "loadScene", sceneText: LEVEL_TEXT, path: LEVEL_PATH});
        await ask(source, {op: "setMode", mode: "play"});
        source.world.entityManager.destroyEntity(await named(source, "Door"));
        const exported = await ask(source, {op: "exportSnapshot"});
        expect(exported.editSnapshotRecordIds).toEqual([2, 5, 7, 9]);

        const target = pointerWorld();
        await ask(target, {
            op: "importSnapshot",
            documentText: exported.documentText,
            editSnapshotText: exported.editSnapshotText,
            editSnapshotRecords: exported.editSnapshotRecords,
            editSnapshotRecordIds: exported.editSnapshotRecordIds,
            mode: exported.mode,
            recordIds: recordIdsOf(exported.records),
        });
        await ask(target, {op: "setMode", mode: "edit"});
        expect(await recordIdsByName(target)).toEqual([["Level", 2], ["Key", 7], ["Lock", 9], ["Door", 5]]);
        const saved = parseSceneDocument(await savedLevel(target));
        expect(recordNamed(saved, "Door").components.Parent).toEqual({entity: 2});
        expect(recordNamed(saved, "Lock").components.Pointer).toEqual({target: 7});
    });

    test("record ids that do not match the document's entity count are refused before the world changes", async () => {
        const harnessed = pointerWorld();
        await ask(harnessed, {op: "loadScene", sceneText: LEVEL_TEXT, path: LEVEL_PATH});
        const exported = await ask(harnessed, {op: "exportSnapshot"});
        const refused = ask(harnessed, {op: "importSnapshot", documentText: exported.documentText, mode: "edit", recordIds: [2]});
        expect(await refused.then(() => "imported", error => (error as Error).message)).toBe('Editor request "importSnapshot" failed: importSnapshot: recordIds lists 1 record ids for 4 document entities');
        expect(await recordIdsByName(harnessed)).toEqual([["Level", 2], ["Door", 5], ["Key", 7], ["Lock", 9]]);
    });

    test("switching away to another document and back restores the ids it had", async () => {
        const harnessed = pointerWorld();
        await ask(harnessed, {op: "loadScene", sceneText: LEVEL_TEXT, path: LEVEL_PATH});
        await ask(harnessed, {op: "destroyEntity", entity: await named(harnessed, "Key")});
        await ask(harnessed, {op: "createEntity", name: "Added"});
        const before = await savedLevel(harnessed);
        const stash = await ask(harnessed, {op: "exportSnapshot"});
        await ask(harnessed, {op: "loadScene", sceneText: OTHER_TEXT, path: OTHER_PATH});
        await ask(harnessed, {op: "importSnapshot", documentText: stash.documentText, mode: "edit", recordIds: recordIdsOf(stash.records)});
        expect(await savedLevel(harnessed)).toBe(before);
        expect(byName(await listed(harnessed), "Added")?.recordId).toBe(10);
    });

    test("scenes keep their own ids, and an entity moved into another scene keeps its id only when that scene has it free", async () => {
        const harnessed = pointerWorld();
        const level = (await ask(harnessed, {op: "loadScene", sceneText: LEVEL_TEXT, path: LEVEL_PATH})).sceneId;
        const other = (await ask(harnessed, {op: "loadScene", sceneText: OTHER_TEXT, path: OTHER_PATH, additive: true})).sceneId;
        expect(await recordIdsByName(harnessed)).toEqual([["Level", 2], ["Door", 5], ["Key", 7], ["Lock", 9], ["Elsewhere", 2], ["Sign", 5]]);
        expect((await ask(harnessed, {op: "saveScene", scene: {id: other, path: OTHER_PATH}})).sceneText).toBe(OTHER_TEXT);

        const elsewhere = await named(harnessed, "Elsewhere");
        await ask(harnessed, {op: "setParent", entity: await named(harnessed, "Key"), parent: elsewhere});
        await ask(harnessed, {op: "setParent", entity: await named(harnessed, "Sign"), parent: await named(harnessed, "Level")});
        expect(byName(await listed(harnessed), "Key")?.recordId).toBe(7);
        expect(byName(await listed(harnessed), "Sign")?.recordId).toBe(10);

        const savedOther = parseSceneDocument((await ask(harnessed, {op: "saveScene", scene: {id: other, path: OTHER_PATH}})).sceneText);
        expect(savedOther.entities.map(record => [record.name, record.id])).toEqual([["Key", 7], ["Elsewhere", 2]]);
        expect(recordNamed(savedOther, "Key").components.Parent).toEqual({entity: 2});
        const savedFirst = parseSceneDocument((await ask(harnessed, {op: "saveScene", scene: {id: level, path: LEVEL_PATH}})).sceneText);
        expect(savedFirst.entities.map(record => [record.name, record.id])).toEqual([["Level", 2], ["Door", 5], ["Lock", 9], ["Sign", 10]]);
        expect(recordNamed(savedFirst, "Lock").components.Pointer).toEqual({target: null});
    });

    test("a whole-world save of scenes whose ids overlap gives the later duplicates fresh ids in that file only", async () => {
        const harnessed = pointerWorld();
        await ask(harnessed, {op: "loadScene", sceneText: LEVEL_TEXT, path: LEVEL_PATH});
        await ask(harnessed, {op: "loadScene", sceneText: OTHER_TEXT, path: OTHER_PATH, additive: true});
        const saved = parseSceneDocument(await savedLevel(harnessed));
        expect(saved.entities.map(record => record.id)).toEqual([2, 5, 7, 9, 10, 11]);
        expect(byName(await listed(harnessed), "Sign")?.recordId).toBe(5);
    });

    test("entities made without a scene file are numbered in creation order and keep those ids once saved", async () => {
        const harnessed = pointerWorld();
        await ask(harnessed, {op: "createEntity", name: "First"});
        await ask(harnessed, {op: "createEntity", name: "Second"});
        expect((await recordIdsByName(harnessed)).filter(([name]) => name === "First" || name === "Second")).toEqual([["First", 1], ["Second", 2]]);
    });

    test("applying a prefab instance keeps the prefab file's ids by child path and numbers an added child after them", async () => {
        const harnessed = pointerWorld();
        const created = await ask(harnessed, {op: "instantiateEntities", documentText: ROBOT_TEXT, prefabSourcePath: ROBOT_PREFAB});
        const robot = created.roots[0];
        await ask(harnessed, {op: "setField", entity: await named(harnessed, "Arm"), typeName: "LocalPosition", key: "xyz", value: [4, 0, 0]});
        await ask(harnessed, {op: "createEntity", name: "Antenna", parent: robot});

        const applied = parseSceneDocument((await ask(harnessed, {op: "applyPrefabInstance", entity: robot})).documentText);
        expect(applied.entities.map(record => [record.name, record.id])).toEqual([["Robot", 3], ["Arm", 8], ["Antenna", 9]]);
        expect(recordNamed(applied, "Arm").components.Parent).toEqual({entity: 3});
        expect(recordNamed(applied, "Arm").components.LocalPosition).toEqual({xyz: [4, 0, 0]});
        expect(recordNamed(applied, "Antenna").components.Parent).toEqual({entity: 3});
    });
});

import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {dirname, join} from "path";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {Component, World} from "../../engine/core";
import type {Entity} from "../../engine/core";
import {NULL_ENTITY} from "../../engine/core/entity";
import {createProjectSchemaRegistry} from "../../engine/project/projectSchemas";
import {deserializeInto, parseSceneDocument, platformSceneAssetLoader, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION, sceneDocumentText, serializeWorld} from "../../engine/scene";
import type {ComponentSchemaRegistry, SceneAssetLoader, SceneDocument} from "../../engine/scene";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {EDITOR_SCHEMAS} from "../../editor/world/editorSchemas";
import {addComponentTo, createEditorEntity, destroyWithDescendants, removeComponentFrom, renameEntity} from "../../editor/world/entityEditing";
import {assignField} from "../../editor/world/fieldEditing";
import {setParent} from "../../editor/world/hierarchyEditing";
import {uniqueRecordIds} from "../../editor/world/sceneRecordIds";
import {CliError} from "../cliArguments";
import {SceneDocumentEditor} from "./sceneEdits";

class Follow extends Component {
    public target: Entity = NULL_ENTITY;
    public route: Entity[] = [];
}

const WORLD_ID = 1;
const PLAYER_ID = 2;
const ENEMY_ID = 3;
const BOSS_ID = 4;
const CAMERA_ID = 5;
const NEW_ID = 6;
const FIRST_SIBLING = 0;
const NO_SIBLING_INDEX = undefined;
const TO_ROOT = undefined;
const SCENE_LABEL = "scenes/main.scene.json";
const PREFAB_PATH = "prefabs/crate.prefab.json";
const INSTANCE_ID = 1;
const INSTANCE_CHILD_ID = 2;

type EntityOf = (id: number) => Entity;

let projectFolder = "";

function fixtureRegistry(): ComponentSchemaRegistry {
    return createProjectSchemaRegistry({
        hostSchemas: EDITOR_SCHEMAS,
        schemas: [{
            kind: "component",
            ctor: Follow,
            name: "Follow",
            fields: [{key: "target", kind: "entity", nullable: true}, {key: "route", kind: "list", element: {kind: "entity", nullable: false}}],
            category: "Test",
        }],
    });
}

function fixtureDocument(): SceneDocument {
    return parseSceneDocument({
        format: SCENE_DOCUMENT_FORMAT,
        version: SCENE_DOCUMENT_VERSION,
        entities: [
            {id: WORLD_ID, name: "world", enabled: true, components: {LocalPosition: {xyz: [10, 0, 0]}, LocalToWorld: {}}},
            {id: PLAYER_ID, name: "player", enabled: true, components: {LocalPosition: {xyz: [1, 2, 0]}, Parent: {entity: WORLD_ID}, LocalToWorld: {}, Follow: {target: ENEMY_ID, route: [ENEMY_ID, BOSS_ID]}}},
            {id: ENEMY_ID, name: "enemy", enabled: true, components: {LocalPosition: {xyz: [0, 3, 0]}, Parent: {entity: WORLD_ID}, LocalToWorld: {}}},
            {id: BOSS_ID, name: "boss", enabled: true, components: {LocalPosition: {xyz: [0, 0, 4]}, Parent: {entity: ENEMY_ID}, LocalToWorld: {}}},
            {id: CAMERA_ID, name: "camera", enabled: true, components: {LocalPosition: {xyz: [0, 0, 5]}, LocalToWorld: {}, Follow: {target: BOSS_ID, route: []}}},
        ],
    });
}

function assetsOf(world: World): SceneAssetLoader {
    return platformSceneAssetLoader(world.platform);
}

function editorSaved(registry: ComponentSchemaRegistry, document: SceneDocument, edit: (world: World, entityOf: EntityOf) => void): string {
    const world = new World({platform: new MemoryPlatform()});
    const loaded = deserializeInto(world, registry, document);
    const idByEntity = new Map(loaded.entities.map((entity, index) => [entity, document.entities[index].id]));
    const entityOf = (id: number) => loaded.entities[document.entities.findIndex(record => record.id === id)];
    edit(world, entityOf);
    const saved = serializeWorld(world, registry, {recordIdsOf: entities => uniqueRecordIds(entities.map(entity => idByEntity.get(entity)))});
    return sceneDocumentText(saved.document);
}

function cliSaved(registry: ComponentSchemaRegistry, document: SceneDocument, edit: (editor: SceneDocumentEditor) => void): string {
    const editor = new SceneDocumentEditor(document, {registry, projectFolder, documentLabel: SCENE_LABEL});
    edit(editor);
    return sceneDocumentText(editor.edited());
}

function canonicalFixture(registry: ComponentSchemaRegistry): SceneDocument {
    return parseSceneDocument(editorSaved(registry, fixtureDocument(), () => undefined));
}

function failureOf(action: () => void): CliError {
    try {
        action();
    } catch (error) {
        if (error instanceof CliError) return error;
        throw error;
    }
    throw new Error("expected the edit to fail");
}

function writeProjectFile(path: string, value: object): void {
    const target = join(projectFolder, path);
    mkdirSync(dirname(target), {recursive: true});
    writeFileSync(target, JSON.stringify(value));
}

describe("scene edits match what the editor saves", () => {
    beforeEach(() => {
        projectFolder = mkdtempSync(join(tmpdir(), "jsengine-data-"));
    });

    afterEach(() => {
        rmSync(projectFolder, {recursive: true, force: true});
    });

    test("no edit writes the document back unchanged", () => {
        const registry = fixtureRegistry();
        const fixture = canonicalFixture(registry);
        expect(cliSaved(registry, fixture, () => undefined)).toBe(sceneDocumentText(fixture));
    });

    test("set writes the value the editor's field edit saves", () => {
        const registry = fixtureRegistry();
        const fixture = canonicalFixture(registry);
        const expected = editorSaved(registry, fixture, (world, entityOf) => {
            assignField(world, registry, assetsOf(world), {entity: entityOf(PLAYER_ID), typeName: "LocalPosition", key: "xyz", value: [-0, 2.5, 7]});
            assignField(world, registry, assetsOf(world), {entity: entityOf(PLAYER_ID), typeName: "Follow", key: "target", value: entityOf(CAMERA_ID)});
        });
        expect(cliSaved(registry, fixture, editor => {
            editor.setField("player", "LocalPosition.xyz", [-0, 2.5, 7]);
            editor.setField(String(PLAYER_ID), "Follow.target", CAMERA_ID);
        })).toBe(expected);
    });

    test("add-component and remove-component place and drop components as the editor does", () => {
        const registry = fixtureRegistry();
        const fixture = canonicalFixture(registry);
        const expected = editorSaved(registry, fixture, (world, entityOf) => {
            addComponentTo(world, registry, assetsOf(world), entityOf(ENEMY_ID), "Follow", {target: entityOf(WORLD_ID)});
            addComponentTo(world, registry, assetsOf(world), entityOf(ENEMY_ID), "LocalScale", {});
            removeComponentFrom(world, registry, entityOf(CAMERA_ID), "Follow");
        });
        expect(cliSaved(registry, fixture, editor => {
            editor.addComponent("enemy", "Follow", {target: WORLD_ID});
            editor.addComponent("enemy", "LocalScale", {});
            editor.removeComponent("camera", "Follow");
        })).toBe(expected);
    });

    test("create-entity takes the next record id and the sibling place the editor gives it", () => {
        const registry = fixtureRegistry();
        const fixture = canonicalFixture(registry);
        const expected = editorSaved(registry, fixture, (world, entityOf) => {
            const created = createEditorEntity(world, registry, assetsOf(world), "spawn", entityOf(WORLD_ID));
            setParent(world, created, entityOf(WORLD_ID), FIRST_SIBLING);
            createEditorEntity(world, registry, assetsOf(world), "loose", undefined);
        });
        expect(cliSaved(registry, fixture, editor => {
            expect(editor.createEntity("spawn", "world", FIRST_SIBLING).json).toEqual({op: "create-entity", entity: {id: NEW_ID, name: "spawn"}, parent: {id: WORLD_ID, name: "world"}, siblingIndex: FIRST_SIBLING});
            editor.createEntity("loose", TO_ROOT, NO_SIBLING_INDEX);
        })).toBe(expected);
    });

    test("destroy-entity removes the subtree and clears every reference into it, in lists too", () => {
        const registry = fixtureRegistry();
        const fixture = canonicalFixture(registry);
        const expected = editorSaved(registry, fixture, (world, entityOf) => {
            destroyWithDescendants(world, entityOf(ENEMY_ID));
        });
        let cleared: unknown;
        expect(cliSaved(registry, fixture, editor => {
            cleared = (editor.destroyEntity("enemy").json as {clearedReferences: unknown}).clearedReferences;
        })).toBe(expected);
        expect(cleared).toEqual([`${PLAYER_ID} Follow.target`, `${PLAYER_ID} Follow.route.0`, `${PLAYER_ID} Follow.route.1`, `${CAMERA_ID} Follow.target`]);
    });

    test("reparent keeps the world position and sibling order the editor's setParent gives", () => {
        const registry = fixtureRegistry();
        const fixture = canonicalFixture(registry);
        const expected = editorSaved(registry, fixture, (world, entityOf) => {
            setParent(world, entityOf(PLAYER_ID), entityOf(CAMERA_ID), NO_SIBLING_INDEX);
            setParent(world, entityOf(BOSS_ID), null, FIRST_SIBLING);
            setParent(world, entityOf(CAMERA_ID), entityOf(WORLD_ID), FIRST_SIBLING);
        });
        const edited = cliSaved(registry, fixture, editor => {
            editor.reparent("player", "camera", NO_SIBLING_INDEX);
            editor.reparent("boss", TO_ROOT, FIRST_SIBLING);
            editor.reparent("camera", "world", FIRST_SIBLING);
        });
        expect(edited).toBe(expected);
        const boss = parseSceneDocument(edited).entities.find(record => record.id === BOSS_ID)!;
        expect(boss.components.LocalPosition).toEqual({xyz: [10, 3, 4]});
        expect(boss.components.Parent).toBeUndefined();
    });

    test("rename renames as the editor does", () => {
        const registry = fixtureRegistry();
        const fixture = canonicalFixture(registry);
        const expected = editorSaved(registry, fixture, (world, entityOf) => renameEntity(world, entityOf(BOSS_ID), "queen"));
        expect(cliSaved(registry, fixture, editor => editor.rename("boss", "queen"))).toBe(expected);
    });

    test("references keep naming the same entities after creates and moves", () => {
        const registry = fixtureRegistry();
        const edited = parseSceneDocument(cliSaved(registry, canonicalFixture(registry), editor => {
            editor.createEntity("spawn", "boss", NO_SIBLING_INDEX);
            editor.reparent("enemy", "camera", FIRST_SIBLING);
            editor.destroyEntity("spawn");
        }));
        const player = edited.entities.find(record => record.id === PLAYER_ID)!;
        expect(player.components.Follow).toEqual({target: ENEMY_ID, route: [ENEMY_ID, BOSS_ID]});
        expect(edited.entities.find(record => record.id === ENEMY_ID)!.components.Parent).toEqual({entity: CAMERA_ID});
    });

    test("a reparent that would make a cycle is refused", () => {
        const registry = fixtureRegistry();
        const editor = new SceneDocumentEditor(canonicalFixture(registry), {registry, projectFolder, documentLabel: SCENE_LABEL});
        expect(failureOf(() => editor.reparent("world", "boss", NO_SIBLING_INDEX)).message).toBe("4 boss is 1 world or one of its descendants, so it cannot become its parent");
        expect(failureOf(() => editor.reparent("enemy", "enemy", NO_SIBLING_INDEX)).message.includes("cannot become its parent")).toBe(true);
    });

    test("unknown types, fields, wrong kinds and dangling references are refused, naming the path", () => {
        const registry = fixtureRegistry();
        const editor = new SceneDocumentEditor(canonicalFixture(registry), {registry, projectFolder, documentLabel: SCENE_LABEL});
        expect(failureOf(() => editor.setField("player", "Folow.target", WORLD_ID)).message.includes(`no component type "Folow"; did you mean Follow`)).toBe(true);
        expect(failureOf(() => editor.setField("player", "Follow.targt", WORLD_ID)).message).toBe(`Follow has no field "targt"; did you mean target?`);
        expect(failureOf(() => editor.setField("player", "LocalPosition.xyz", "far")).message.includes("LocalPosition.xyz")).toBe(true);
        expect(failureOf(() => editor.setField("player", "Follow.route.0", 99)).message).toBe("Follow.route.0 refers to entity 99, which is not in this file");
        expect(failureOf(() => editor.setField("player", "Follow.route.0", null)).message).toBe("Follow.route.0 needs an entity id; it cannot be null");
        expect(failureOf(() => editor.setField("player", "Parent.entity", CAMERA_ID)).message.includes("jsengine data reparent")).toBe(true);
        expect(failureOf(() => editor.addComponent("player", "Follow", {})).message).toBe("2 player already has Follow");
        expect(failureOf(() => editor.addComponent("boss", "Follow", {targett: 1})).message).toBe(`Follow has no field "targett"; did you mean target?`);
        expect(failureOf(() => editor.removeComponent("boss", "Folow")).message.includes("4 boss has no Folow")).toBe(true);
    });

    test("an edit inside a prefab instance refreshes the instance's overrides as the editor does", () => {
        const registry = fixtureRegistry();
        const prefab = {
            format: SCENE_DOCUMENT_FORMAT,
            version: SCENE_DOCUMENT_VERSION,
            entities: [
                {id: INSTANCE_ID, name: "crate", enabled: true, components: {LocalPosition: {xyz: [0, 0, 0]}, LocalToWorld: {}}},
                {id: INSTANCE_CHILD_ID, name: "lid", enabled: true, components: {LocalPosition: {xyz: [0, 1, 0]}, Parent: {entity: INSTANCE_ID}, LocalToWorld: {}}},
            ],
        };
        writeProjectFile(PREFAB_PATH, prefab);
        const scene = parseSceneDocument({
            ...prefab,
            entities: [
                {...prefab.entities[0], components: {...prefab.entities[0].components, PrefabInstance: {sourcePath: PREFAB_PATH, overrides: []}}},
                prefab.entities[1],
            ],
        });
        const edited = parseSceneDocument(cliSaved(registry, scene, editor => editor.setField("lid", "LocalPosition.xyz", [0, 2, 0])));
        expect(edited.entities[0].components.PrefabInstance).toEqual({sourcePath: PREFAB_PATH, overrides: ["0/LocalPosition.xyz"]});
    });
});

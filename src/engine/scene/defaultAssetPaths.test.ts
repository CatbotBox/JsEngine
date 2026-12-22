import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {Component, Resource, World} from "../core";
import type {ComponentCtor, Entity} from "../core";
import {componentSchema, resourceSchema, structFields} from "./componentSchemaBuilder";
import {ComponentSchemaRegistry} from "./componentSchemaRegistry";
import {DATA_ASSET_FORMAT, DATA_ASSET_VERSION} from "./dataAssetDocument";
import {dataAssetsOf, serializeDataAsset} from "./dataAssets";
import {registerEngineComponentSchemas} from "./engineComponentSchemas";
import {PrefabAsset} from "./prefabAsset";
import {prefabSpawnerOf} from "./prefabSpawner";
import {platformSceneAssetLoader} from "./sceneAssets";
import {assetReferencesOfEditedFields, assetReferencesOfFields} from "./sceneAssetReferences";
import {FIRST_SCENE_ENTITY_ID, parseSceneDocument, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "./sceneDocument";
import type {SceneFieldValues} from "./sceneDocument";
import {sceneEntitiesInCreationOrder} from "./sceneEntityRows";
import {SceneManager} from "./sceneManager";
import {serializeWorld} from "./sceneSerialization";

const SHOT_PATH = "prefabs/shot.prefab.json";
const OTHER_SHOT_PATH = "prefabs/other.prefab.json";
const SCENE_PATH = "scenes/range.scene.json";
const ARSENAL_PATH = "data/arsenal.asset.json";
const LAUNCHER_PREFAB_PATH = "prefabs/launcher.prefab.json";
const LAUNCHER_NAME = "launcher";
const EMPTY_DEFAULT_PATH = "";

class Spare {
    public shot: PrefabAsset | undefined = undefined;
}

class Launcher extends Component {
    public static readonly schema = componentSchema(Launcher, "Launcher")
        .prefab("shot", {defaultPath: SHOT_PATH})
        .struct("spare", structFields<Spare>().prefab("shot", {defaultPath: SHOT_PATH}).build(), {typeName: "Spare", create: () => new Spare()})
        .build();

    public shot: PrefabAsset | undefined = undefined;
    public spare = new Spare();
}

class Arsenal extends Resource {
    public static readonly schema = resourceSchema(Arsenal, "Arsenal").prefab("shot", {defaultPath: SHOT_PATH}).build();

    public shot: PrefabAsset | undefined = undefined;
}

class MovedLauncher extends Component {
    public static readonly schema = componentSchema(MovedLauncher, "Launcher")
        .prefab("shot", {defaultPath: OTHER_SHOT_PATH})
        .struct("spare", structFields<Spare>().prefab("shot", {defaultPath: OTHER_SHOT_PATH}).build(), {typeName: "Spare", create: () => new Spare()})
        .build();

    public shot: PrefabAsset | undefined = undefined;
    public spare = new Spare();
}

class EmptyDefault extends Component {
    public static readonly schema = componentSchema(EmptyDefault, "EmptyDefault").prefab("shot", {defaultPath: EMPTY_DEFAULT_PATH}).build();

    public shot: PrefabAsset | undefined = undefined;
}

function documentText(launcher: SceneFieldValues): string {
    return JSON.stringify({
        format: SCENE_DOCUMENT_FORMAT,
        version: SCENE_DOCUMENT_VERSION,
        entities: [{id: FIRST_SCENE_ENTITY_ID, name: LAUNCHER_NAME, enabled: true, components: {LocalPosition: {xyz: [0, 0, 0]}, Launcher: launcher}}],
    });
}

function shotText(): string {
    return JSON.stringify({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [{id: FIRST_SCENE_ENTITY_ID, name: "shot", enabled: true, components: {}}]});
}

function registry(launcher: ComponentCtor<Component> = Launcher): ComponentSchemaRegistry {
    const result = new ComponentSchemaRegistry();
    registerEngineComponentSchemas(result);
    result.registerComponentClass(launcher);
    result.registerResourceClass(Arsenal);
    return result;
}

function worldWith(files: Readonly<Record<string, string>>): World {
    return new World({platform: new MemoryPlatform({files: {[SHOT_PATH]: shotText(), [OTHER_SHOT_PATH]: shotText(), ...files}})});
}

function launcherOf(world: World, launcherType: ComponentCtor<Component> = Launcher): Launcher {
    const entity: Entity | undefined = sceneEntitiesInCreationOrder(world).find(candidate => world.entityManager.nameOf(candidate) === LAUNCHER_NAME);
    return world.entityManager.getComponent(entity!, launcherType) as Launcher;
}

interface LoadedLauncher {
    readonly world: World;
    readonly launcher: Launcher;
    readonly preloaded: string[][];
}

async function loadedSceneText(text: string, launcherType: ComponentCtor<Component> = Launcher): Promise<LoadedLauncher> {
    const world = worldWith({[SCENE_PATH]: text});
    const preloaded: string[][] = [];
    const scenes = new SceneManager(world, registry(launcherType), {preload: async paths => {
        preloaded.push([...paths]);
    }});
    scenes.loadPrepared(await scenes.prepare(SCENE_PATH));
    return {world, launcher: launcherOf(world, launcherType), preloaded};
}

async function loadedLauncher(launcher: SceneFieldValues): Promise<LoadedLauncher> {
    return loadedSceneText(documentText(launcher));
}

async function savedLauncherFields(launcher: SceneFieldValues): Promise<SceneFieldValues> {
    const {world} = await loadedLauncher(launcher);
    const saved = serializeWorld(world, registry()).document;
    return saved.entities.find(record => record.name === LAUNCHER_NAME)!.components.Launcher;
}

describe("default asset paths on schema fields", () => {
    test("a scene that leaves the field out loads and preloads the default asset, at the top level and inside a struct", async () => {
        const {launcher, preloaded} = await loadedLauncher({spare: {}});
        expect(launcher.shot?.sourcePath).toBe(SHOT_PATH);
        expect(launcher.spare.shot?.sourcePath).toBe(SHOT_PATH);
        expect(preloaded).toEqual([[SCENE_PATH], [SHOT_PATH]]);
    });

    test("null keeps the field empty and an authored path wins over the default", async () => {
        const {launcher, preloaded} = await loadedLauncher({shot: null, spare: {shot: {path: OTHER_SHOT_PATH}}});
        expect(launcher.shot).toBeUndefined();
        expect(launcher.spare.shot?.sourcePath).toBe(OTHER_SHOT_PATH);
        expect(preloaded).toEqual([[SCENE_PATH], [OTHER_SHOT_PATH]]);
    });

    test("a prefab that leaves the field out spawns with the default asset", () => {
        const world = worldWith({});
        const spawner = prefabSpawnerOf(world, registry(), platformSceneAssetLoader({files: world.platform.files, inflate: world.platform.inflate}));
        const prefab = new PrefabAsset(LAUNCHER_PREFAB_PATH, parseSceneDocument(documentText({spare: {}})));
        const spawned = spawner.spawn(world.entityManager, prefab);
        const launcher = world.entityManager.getComponent<Launcher>(spawned.root, Launcher)!;
        expect(launcher.shot?.sourcePath).toBe(SHOT_PATH);
        expect(launcher.spare.shot?.sourcePath).toBe(SHOT_PATH);
    });

    test("a data asset that leaves the field out loads the default asset", () => {
        const world = worldWith({[ARSENAL_PATH]: JSON.stringify({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: "Arsenal", fields: {}})});
        const arsenal = dataAssetsOf(world, registry()).load(ARSENAL_PATH, Arsenal);
        expect(arsenal.shot?.sourcePath).toBe(SHOT_PATH);
    });

    test("whole records reference the default asset; partial edits reference only what they name", () => {
        const fields = registry().resourceByName("Arsenal")!.fields;
        expect(assetReferencesOfFields(fields, {})).toEqual([{kind: "prefab", path: SHOT_PATH}]);
        expect(assetReferencesOfFields(fields, {shot: null})).toEqual([]);
        expect(assetReferencesOfEditedFields(fields, {})).toEqual([]);
        expect(assetReferencesOfEditedFields(fields, {shot: {path: OTHER_SHOT_PATH}})).toEqual([{kind: "prefab", path: OTHER_SHOT_PATH}]);
    });

    test("saving writes a field that holds its default as absent and every other value as it is, at the top level and inside a struct", async () => {
        expect(await savedLauncherFields({spare: {}})).toEqual({spare: {}});
        expect(await savedLauncherFields({shot: {path: SHOT_PATH}, spare: {shot: {path: SHOT_PATH}}})).toEqual({spare: {}});
        expect(await savedLauncherFields({shot: null, spare: {shot: {path: OTHER_SHOT_PATH}}})).toEqual({shot: null, spare: {shot: {path: OTHER_SHOT_PATH}}});
    });

    test("a saved scene follows a changed default, while a saved null stays empty", async () => {
        const {world} = await loadedLauncher({spare: {shot: null}});
        const saved = JSON.stringify(serializeWorld(world, registry()).document);
        const {launcher} = await loadedSceneText(saved, MovedLauncher);
        expect(launcher.shot?.sourcePath).toBe(OTHER_SHOT_PATH);
        expect(launcher.spare.shot).toBeUndefined();
    });

    test("a saved data asset leaves out a field that holds its default", () => {
        const world = worldWith({[ARSENAL_PATH]: JSON.stringify({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: "Arsenal", fields: {}})});
        const assets = registry();
        const arsenal = dataAssetsOf(world, assets).load(ARSENAL_PATH, Arsenal);
        expect(JSON.parse(serializeDataAsset(assets, arsenal)).fields).toEqual({});
        arsenal.shot = undefined;
        expect(JSON.parse(serializeDataAsset(assets, arsenal)).fields).toEqual({shot: null});
    });

    test("an empty default path fails the load of an instance that leaves the field out, naming the field", async () => {
        const text = JSON.stringify({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [{id: FIRST_SCENE_ENTITY_ID, name: LAUNCHER_NAME, enabled: true, components: {EmptyDefault: {}}}]});
        let failure = "";
        try {
            await loadedSceneText(text, EmptyDefault);
        } catch (error) {
            failure = String(error);
        }
        expect(failure).toBe(`Error: Scene field entities[0].components.EmptyDefault.shot.path: expected a non-empty file path, got ""`);
    });
});

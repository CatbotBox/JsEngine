import {describe, expect, test} from "../testing/harness";
import {engineRegistry} from "../testing/engineRegistry";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {failureOf} from "../testing/promises";
import {dataAssetText, sceneOf, sceneText} from "../testing/sceneDocuments";
import {Component, Resource, World} from "../core";
import {componentSchema, resourceSchema, structFields} from "./componentSchemaBuilder";
import type {ComponentSchemaRegistry} from "./componentSchemaRegistry";
import {dataAssetsOf, serializeDataAsset} from "./dataAssets";
import {PrefabAsset} from "./prefabAsset";
import {PrefabSpawner} from "./prefabSpawner";
import {assetReferencesOfEditedFields, assetReferencesOfFields} from "./sceneAssetReferences";
import type {SceneFieldValues} from "./sceneDocument";
import {SceneManager} from "./sceneManager";
import {serializeWorld} from "./sceneSerialization";

const SHOT_PATH = "prefabs/shot.prefab.json";
const OTHER_SHOT_PATH = "prefabs/other.prefab.json";
const SCENE_PATH = "scenes/range.scene.json";
const ARSENAL_PATH = "data/arsenal.asset.json";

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

class EmptyDefault extends Component {
    public static readonly schema = componentSchema(EmptyDefault, "EmptyDefault").prefab("shot", {defaultPath: ""}).build();
    public shot: PrefabAsset | undefined = undefined;
}

interface LoadedScene {
    readonly world: World;
    readonly registry: ComponentSchemaRegistry;
    readonly launcher: Launcher;
    readonly preloaded: string[][];
}

async function loaded(components: Readonly<Record<string, SceneFieldValues>>): Promise<LoadedScene> {
    const world = new World({platform: new MemoryPlatform({files: {
        [SCENE_PATH]: sceneText({components}),
        [SHOT_PATH]: sceneText({name: "shot"}),
        [OTHER_SHOT_PATH]: sceneText({name: "shot"}),
        [ARSENAL_PATH]: dataAssetText("Arsenal", {}),
    }})});
    const registry = engineRegistry(), preloaded: string[][] = [];
    registry.registerComponentClasses([Launcher, EmptyDefault]);
    registry.registerResourceClass(Arsenal);
    const scenes = new SceneManager(world, registry, {preload: async paths => {
        preloaded.push([...paths]);
    }});
    const {entities} = scenes.loadPrepared(await scenes.prepare(SCENE_PATH));
    return {world, registry, launcher: world.entityManager.getComponent<Launcher>(entities[0], Launcher)!, preloaded};
}

function shotPathsOf(launcher: Launcher): (string | undefined)[] {
    return [launcher.shot?.sourcePath, launcher.spare.shot?.sourcePath];
}

describe("default asset paths on schema fields", () => {
    test("a scene that leaves the field out loads and preloads the default asset, at the top level and inside a struct", async () => {
        const {launcher, preloaded} = await loaded({Launcher: {spare: {}}});
        expect([shotPathsOf(launcher), preloaded]).toEqual([[SHOT_PATH, SHOT_PATH], [[SCENE_PATH], [SHOT_PATH]]]);
    });

    test("null keeps the field empty and an authored path wins over the default", async () => {
        const {launcher, preloaded} = await loaded({Launcher: {shot: null, spare: {shot: {path: OTHER_SHOT_PATH}}}});
        expect([shotPathsOf(launcher), preloaded]).toEqual([[undefined, OTHER_SHOT_PATH], [[SCENE_PATH], [OTHER_SHOT_PATH]]]);
    });

    test("saving writes a field that holds its default as absent and every other value as it is, at the top level and inside a struct", async () => {
        const saved = async (launcher: SceneFieldValues) => {
            const {world, registry} = await loaded({Launcher: launcher});
            return serializeWorld(world, registry).document.entities[0].components.Launcher;
        };
        expect(await saved({shot: {path: SHOT_PATH}, spare: {shot: {path: SHOT_PATH}}})).toEqual({spare: {}});
        expect(await saved({shot: null, spare: {shot: {path: OTHER_SHOT_PATH}}})).toEqual({shot: null, spare: {shot: {path: OTHER_SHOT_PATH}}});
    });

    test("a prefab that leaves the field out spawns with the default asset", async () => {
        const {world} = await loaded({});
        const spawned = world.resources.get(PrefabSpawner).spawn(world.entityManager, new PrefabAsset("prefabs/launcher.prefab.json", sceneOf({components: {Launcher: {spare: {}}}})));
        expect(shotPathsOf(spawned.rootComponent(Launcher))).toEqual([SHOT_PATH, SHOT_PATH]);
    });

    test("a data asset that leaves the field out loads the default asset and saves without it", async () => {
        const {world, registry} = await loaded({});
        const arsenal = dataAssetsOf(world, registry).load(ARSENAL_PATH, Arsenal);
        const savedFields = () => JSON.parse(serializeDataAsset(registry, arsenal)).fields;
        expect([arsenal.shot?.sourcePath, savedFields()]).toEqual([SHOT_PATH, {}]);
        arsenal.shot = undefined;
        expect(savedFields()).toEqual({shot: null});
    });

    test("whole records reference the default asset; partial edits reference only what they name", () => {
        const {fields} = Arsenal.schema;
        expect(assetReferencesOfFields(fields, {})).toEqual([{kind: "prefab", path: SHOT_PATH}]);
        expect(assetReferencesOfFields(fields, {shot: null})).toEqual([]);
        expect(assetReferencesOfEditedFields(fields, {})).toEqual([]);
        expect(assetReferencesOfEditedFields(fields, {shot: {path: OTHER_SHOT_PATH}})).toEqual([{kind: "prefab", path: OTHER_SHOT_PATH}]);
    });

    test("an empty default path fails the load of an instance that leaves the field out, naming the field", async () => {
        expect(await failureOf(loaded({EmptyDefault: {}}))).toBe(`Scene field entities[0].components.EmptyDefault.shot.path: expected a non-empty file path, got ""`);
    });
});

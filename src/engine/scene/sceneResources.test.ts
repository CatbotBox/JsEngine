import {describe, expect, test} from "../testing/harness";
import {engineRegistry} from "../testing/engineRegistry";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {sceneOf, sceneText} from "../testing/sceneDocuments";
import {NULL_ENTITY, Resource, World} from "../core";
import type {Entity} from "../core";
import {Vec} from "../math/types/vec";
import {Camera} from "../rendering/camera";
import {LocalPosition} from "../translation/localPosition";
import type {ComponentSchemaRegistry} from "./componentSchemaRegistry";
import {resourceSchema} from "./componentSchemaBuilder";
import type {PrefabAsset} from "./prefabAsset";
import {platformSceneAssetLoader} from "./sceneAssets";
import {sceneAssetPaths} from "./sceneAssetReferences";
import type {SceneDocument} from "./sceneDocument";
import {deserializeInto} from "./sceneDeserialization";
import {SceneManager} from "./sceneManager";
import {serializeWorld} from "./sceneSerialization";

const SHOT_PATH = "prefabs/shot.prefab.json";
const SAVED_WAVE = 7;

class Scoreboard extends Resource {
    public static readonly schema = resourceSchema(Scoreboard, "Scoreboard").integer("wave").string("title").build();
    public wave = 1;
    public title = "swarm";
}

class Focus extends Resource {
    public static readonly schema = resourceSchema(Focus, "Focus").entity("target").build();
    public target: Entity = NULL_ENTITY;
}

class Arsenal extends Resource {
    public static readonly schema = resourceSchema(Arsenal, "Arsenal").prefab("shot").build();
    public shot: PrefabAsset | undefined = undefined;
}

class Unsaved extends Resource {
    public count = 0;
}

function newWorld(): World {
    return new World({platform: new MemoryPlatform({files: {[SHOT_PATH]: sceneText({})}})});
}

function registry(): ComponentSchemaRegistry {
    const result = engineRegistry();
    result.registerResourceClasses([Scoreboard, Focus, Arsenal]);
    return result;
}

function sceneWith(resources: SceneDocument["resources"], ...entities: SceneDocument["entities"]): SceneDocument {
    return {...sceneOf(...entities), resources};
}

describe("scene resources", () => {
    test("registered resources that exist are saved and load into a created or reused one, with entity references following the entities", () => {
        const source = newWorld();
        expect(serializeWorld(source, registry()).document.resources).toBeUndefined();
        source.resources.getOrCreate(Focus).target = source.entityManager.createEntity("target");
        source.resources.getOrCreate(Scoreboard).wave = SAVED_WAVE;
        source.resources.getOrCreate(Unsaved).count = 4;
        const saved = serializeWorld(source, registry()).document;
        expect(saved.resources).toEqual({Scoreboard: {wave: SAVED_WAVE, title: "swarm"}, Focus: {target: 1}});

        const world = newWorld(), existing = world.resources.getOrCreate(Scoreboard);
        world.entityManager.destroyEntity(world.entityManager.createEntity("filler"));
        const loaded = deserializeInto(world, registry(), saved);
        expect(world.resources.get(Scoreboard)).toBe(existing);
        expect([existing.wave, world.resources.get(Focus).target]).toEqual([SAVED_WAVE, loaded.entities[0]]);
    });

    test("a runtime load never removes or resets a resource the document does not list", () => {
        const world = newWorld(), scenes = new SceneManager(world, registry());
        scenes.loadDocument(sceneWith({Scoreboard: {wave: SAVED_WAVE, title: "first"}}));
        const scoreboard = world.resources.get(Scoreboard);
        scenes.loadDocument(sceneWith({Focus: {target: null}}), {mode: "single"});
        expect(world.resources.get(Scoreboard)).toBe(scoreboard);
        expect([scoreboard.wave, scoreboard.title]).toEqual([SAVED_WAVE, "first"]);
    });

    test("unknown resource types throw, or are skipped and reported", () => {
        const scene = sceneWith({Mystery: {value: 1}, Scoreboard: {wave: SAVED_WAVE}}), world = newWorld();
        expect(() => deserializeInto(newWorld(), registry(), scene)).toThrow(`Scene document: resources.Mystery: the resource type "Mystery" is not registered`);
        expect(deserializeInto(world, registry(), scene, {unknownComponentTypes: "skip"}).report.skippedResourceTypes).toEqual(["Mystery"]);
        expect(world.resources.get(Scoreboard).wave).toBe(SAVED_WAVE);
    });

    test("resource asset paths are listed for preloading and load through the asset loader", () => {
        const scene = sceneWith({Arsenal: {shot: {path: SHOT_PATH}}}), world = newWorld();
        expect(sceneAssetPaths(scene, registry())).toEqual([{kind: "prefab", path: SHOT_PATH}]);
        deserializeInto(world, registry(), scene, {assets: platformSceneAssetLoader(world.platform)});
        expect(world.resources.get(Arsenal).shot?.sourcePath).toBe(SHOT_PATH);
    });

    test("reporting schema changes keeps defaults for new fields, drops removed ones and lists both per type", () => {
        const world = newWorld();
        const loaded = deserializeInto(world, registry(), sceneWith(
            {Scoreboard: {wave: SAVED_WAVE, retired: true}},
            ...sceneOf({components: {LocalPosition: {xyz: [1, 2, 3], wobble: 4}}}, {components: {Camera: {nearPlaneDistance: 0.25}}}).entities,
        ), {schemaChanges: "report"});
        expect(loaded.report.changedSchemas).toEqual([
            {typeName: "Camera", addedKeys: ["farPlaneDistance"], removedKeys: []},
            {typeName: "LocalPosition", addedKeys: [], removedKeys: ["wobble"]},
            {typeName: "Scoreboard", addedKeys: ["title"], removedKeys: ["retired"]},
        ]);
        expect(Vec.toArray(world.entityManager.getComponent<LocalPosition>(loaded.entities[0], LocalPosition)!.xyz)).toEqual([1, 2, 3]);
        const camera = world.entityManager.getComponent<Camera>(loaded.entities[1], Camera)!;
        expect([camera.nearPlaneDistance, camera.farPlaneDistance]).toEqual([0.25, new Camera().farPlaneDistance]);
        expect(world.resources.get(Scoreboard).title).toBe("swarm");
    });
});

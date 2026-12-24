import {describe, expect, test} from "../testing/harness";
import {engineRegistry} from "../testing/engineRegistry";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {dataAssetText, sceneOf, sceneText} from "../testing/sceneDocuments";
import {Component, Resource, World} from "../core";
import type {Entity} from "../core";
import {NULL_ENTITY} from "../core/entity";
import type {ComponentSchemaRegistry} from "./componentSchemaRegistry";
import {componentSchema, resourceSchema, structFields} from "./componentSchemaBuilder";
import {PrefabAsset} from "./prefabAsset";
import {platformSceneAssetLoader} from "./sceneAssets";
import {SceneManager} from "./sceneManager";
import {serializeWorld} from "./sceneSerialization";
import {deserializeInto} from "./sceneDeserialization";
import {applySceneInPlace} from "./sceneInPlaceApply";

const FILLER_ENTITIES = 5;
const SQUAD_RANK = 3;
const SCENE_PATH = "scenes/level.scene.json";
const PREFAB_PATH = "prefabs/enemy.prefab.json";
const TUNING_PATH = "data/tuning.asset.json";
const NESTED_PREFAB_PATH = "prefabs/minion.prefab.json";

class Leader {
    public target: Entity = NULL_ENTITY;
    public rank = 1;
}

class Squad extends Component {
    public static readonly schema = componentSchema(Squad, "Squad")
        .list("members", {kind: "entity", nullable: true})
        .struct("leader", structFields<Leader>().entity("target").integer("rank").build(), {typeName: "Leader", create: () => new Leader()})
        .build();

    public members: Entity[] = [];
    public leader = new Leader();
}

class Tuning extends Resource {
    public static readonly schema = resourceSchema(Tuning, "Tuning").prefab("minion").build();
    public minion: PrefabAsset | undefined = undefined;
}

class Spawner extends Component {
    public static readonly schema = componentSchema(Spawner, "Spawner")
        .list("waves", {kind: "struct", fields: structFields<{enemy: PrefabAsset | undefined}>().prefab("enemy").build()})
        .dataAsset("tuning", Tuning, "Tuning")
        .prefab("boss")
        .build();

    public waves: {enemy: PrefabAsset | undefined}[] = [];
    public tuning: Tuning | undefined = undefined;
    public boss: PrefabAsset | undefined = undefined;
}

function registry(): ComponentSchemaRegistry {
    const result = engineRegistry();
    result.registerResourceClass(Tuning);
    result.registerComponentClasses([Squad, Spawner]);
    return result;
}

function newWorld(): World {
    return new World({platform: new MemoryPlatform()});
}

function squadOf(world: World, entity: Entity): Squad {
    return world.entityManager.getComponent<Squad>(entity, Squad)!;
}

const SQUAD_SCENE = sceneOf(
    {name: "first"},
    {name: "second"},
    {name: "squad", components: {Squad: {members: [1, 2, null], leader: {target: 2, rank: SQUAD_RANK}}}},
);

describe("entity references nested in lists and structs", () => {
    test("load as the created entities' handles, save as scene ids, and follow a recreated entity after an in-place restore", () => {
        const schemas = registry(), world = newWorld();
        for (let i = 0; i < FILLER_ENTITIES; i++) world.entityManager.destroyEntity(world.entityManager.createEntity("filler"));
        const [first, second, squadEntity] = deserializeInto(world, schemas, SQUAD_SCENE).entities;
        const squad = squadOf(world, squadEntity);
        expect(squad.leader).toBeInstanceOf(Leader);
        expect([squad.members, squad.leader.target, squad.leader.rank]).toEqual([[first, second, NULL_ENTITY], second, SQUAD_RANK]);
        const snapshot = serializeWorld(world, schemas);
        expect(snapshot.document.entities).toEqual(SQUAD_SCENE.entities);

        world.entityManager.destroyEntity(second);
        const recreated = applySceneInPlace(world, schemas, snapshot).entities[1];
        expect(recreated).not.toBe(second);
        expect([squad.members, squad.leader.target]).toEqual([[first, recreated, NULL_ENTITY], recreated]);
    });

    test("dangling nested references load as null and are reported with their element path", () => {
        const world = newWorld();
        const loaded = deserializeInto(world, registry(), sceneOf({components: {Squad: {members: [1, 9], leader: {target: 8, rank: 1}}}}));
        expect(squadOf(world, loaded.entities[0]).members).toEqual([loaded.entities[0], NULL_ENTITY]);
        expect(loaded.report.danglingEntityRefs).toEqual(["entities[0].components.Squad.members[1]", "entities[0].components.Squad.leader.target"]);
    });

    test("struct keys a schema lost throw when strict and are reported as schema changes otherwise", () => {
        const schemas = registry(), renamed = sceneOf({components: {Squad: {leader: {target: null, level: 2}}}});
        expect(() => deserializeInto(newWorld(), schemas, renamed)).toThrow(`Scene field entities[0].components.Squad.leader: Leader has no field "level"`);
        expect(deserializeInto(newWorld(), schemas, renamed, {schemaChanges: "report"}).report.changedSchemas).toEqual([
            {typeName: "Leader", addedKeys: ["rank"], removedKeys: ["level"]},
            {typeName: "Squad", addedKeys: ["members"], removedKeys: []},
        ]);
    });
});

describe("prefab and data asset references", () => {
    test("loading a scene preloads the prefabs and data assets it references, then what they reference, and shares each loaded prefab", async () => {
        const spawnerFields = {waves: [{enemy: {path: PREFAB_PATH}}, {enemy: null}], tuning: {path: TUNING_PATH}, boss: {path: PREFAB_PATH}};
        const world = new World({platform: new MemoryPlatform({files: {
            [SCENE_PATH]: sceneText({components: {Spawner: spawnerFields}}),
            [PREFAB_PATH]: sceneText({}),
            [TUNING_PATH]: dataAssetText("Tuning", {minion: {path: NESTED_PREFAB_PATH}}),
            [NESTED_PREFAB_PATH]: sceneText({}),
        }})});
        const schemas = registry(), batches: string[][] = [];
        const scenes = new SceneManager(world, schemas, {preload: async paths => {
            batches.push([...paths]);
        }});
        const {entities} = scenes.loadPrepared(await scenes.prepare(SCENE_PATH));
        expect(batches).toEqual([[SCENE_PATH], [PREFAB_PATH, TUNING_PATH], [NESTED_PREFAB_PATH]]);
        const spawner = world.entityManager.getComponent<Spawner>(entities[0], Spawner)!;
        expect(spawner.boss).toBeInstanceOf(PrefabAsset);
        expect(spawner.waves).toEqual([{enemy: spawner.boss}, {enemy: undefined}]);
        expect(spawner.waves[0].enemy).toBe(spawner.boss);
        expect(spawner.tuning).toBeInstanceOf(Tuning);
        expect(spawner.tuning!.minion!.sourcePath).toBe(NESTED_PREFAB_PATH);
        expect(serializeWorld(world, schemas).document.entities[0].components.Spawner).toEqual(spawnerFields);
    });

    test("the platform loader without a DataAssets refuses data asset references", () => {
        expect(() => platformSceneAssetLoader(new MemoryPlatform()).loadDataAsset(TUNING_PATH, Tuning)).toThrow(`Loading the data asset "${TUNING_PATH}" needs a DataAssets resource`);
    });
});

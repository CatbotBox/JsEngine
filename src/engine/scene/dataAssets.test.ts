import {describe, expect, test} from "../testing/harness";
import {engineRegistry} from "../testing/engineRegistry";
import {MemoryFileSource, MemoryPlatform} from "../testing/memoryPlatform";
import {dataAssetText, sceneOf} from "../testing/sceneDocuments";
import {Component, Resource, World} from "../core";
import type {Entity} from "../core";
import {NULL_ENTITY} from "../core/entity";
import type {ComponentSchemaRegistry} from "./componentSchemaRegistry";
import {componentSchema, resourceSchema, structFields} from "./componentSchemaBuilder";
import {DATA_ASSET_FORMAT, DATA_ASSET_VERSION, dataAssetPathOf, parseDataAssetDocument} from "./dataAssetDocument";
import {DataAssets, dataAssetsOf, encodeDataAssetFields, serializeDataAsset} from "./dataAssets";
import type {DataAssetReloaded, DataAssetSchemaChanges, DataAssetsSettings} from "./dataAssets";
import {PrefabSpawner} from "./prefabSpawner";
import {describeSchemaChange} from "./schemaChanges";
import {SceneLoader} from "./sceneLoader";
import {SceneManager} from "./sceneManager";
import {serializeWorld} from "./sceneSerialization";

const TUNING_PATH = "data/swarm.tuning.asset.json";
const STATE_PATH = "data/state.asset.json";
const MISSING_PATH = "data/missing.asset.json";
const SAVED_SPEED = 5;
const RELOADED_SPEED = 9;

class Range {
    public min = 0;
    public max = 1;
}

class Tuning extends Resource {
    public static readonly schema = resourceSchema(Tuning, "Tuning")
        .number("speed")
        .nullableNumber("limit", {uncapped: true})
        .list("waves", {kind: "integer"})
        .struct("spread", structFields<Range>().number("min").number("max").build(), {typeName: "Range", create: () => new Range()})
        .build();

    public speed = 2;
    public limit: number | undefined = undefined;
    public waves: number[] = [1];
    public spread = new Range();
}

class Score extends Resource {
    public static readonly schema = resourceSchema(Score, "Score").integer("points").build();
    public points = 0;
}

class Focus extends Resource {
    public static readonly schema = resourceSchema(Focus, "Focus").entity("target").build();
    public target: Entity = NULL_ENTITY;
}

class Unregistered extends Resource {
}

class Spawner extends Component {
    public static readonly schema = componentSchema(Spawner, "Spawner").dataAsset("tuning", Tuning, "Tuning").build();
    public tuning: Tuning | undefined = undefined;
}

interface Setup {
    readonly files: MemoryFileSource;
    readonly world: World;
    readonly schemas: ComponentSchemaRegistry;
    readonly assets: DataAssets;
}

function setup(settings?: DataAssetsSettings): Setup {
    const files = new MemoryFileSource({
        [TUNING_PATH]: dataAssetText("Tuning", {speed: SAVED_SPEED, limit: "Infinity", spread: {max: 4}}),
        [STATE_PATH]: dataAssetText("Score", {points: 3}),
    });
    const world = new World({platform: new MemoryPlatform({fileSource: files})}), schemas = engineRegistry();
    schemas.registerResourceClasses([Tuning, Score, Focus]);
    schemas.registerComponentClass(Spawner);
    return {files, world, schemas, assets: dataAssetsOf(world, schemas, world.platform, settings)};
}

describe("DataAssets", () => {
    test("loads a file into a created resource, keeping defaults for keys the file leaves out, and caches it by path", () => {
        const {assets, world, schemas} = setup();
        expect(assets.isLoaded(TUNING_PATH)).toBe(false);
        const tuning = assets.load(TUNING_PATH, Tuning);
        expect(tuning).toBeInstanceOf(Tuning);
        expect([tuning.speed, tuning.limit, tuning.waves]).toEqual([SAVED_SPEED, Number.POSITIVE_INFINITY, [1]]);
        expect(tuning.spread).toBeInstanceOf(Range);
        expect([tuning.spread.min, tuning.spread.max]).toEqual([0, 4]);
        expect(dataAssetsOf(world, schemas).load(`./${TUNING_PATH}`)).toBe(tuning);
        expect([assets.isLoaded(`./${TUNING_PATH}`), dataAssetPathOf(tuning)]).toEqual([true, TUNING_PATH]);
    });

    test("a type mismatch, loaded or not, and a missing file throw naming the path", () => {
        const {assets} = setup();
        expect(() => assets.load(STATE_PATH, Tuning)).toThrow(`Data asset "${STATE_PATH}": expected a Tuning, but the file holds a Score`);
        assets.load(TUNING_PATH, Tuning);
        expect(() => assets.load(TUNING_PATH, Score)).toThrow(`Data asset "${TUNING_PATH}": expected a Score, but the file holds a Tuning`);
        expect(() => assets.load(MISSING_PATH, Tuning)).toThrow(`Data asset "${MISSING_PATH}" does not exist`);
    });

    test("an unregistered type, entity fields, and unknown or unfit fields are refused naming the path", () => {
        const {files, assets, schemas} = setup();
        const refused: readonly (readonly [text: string, message: string])[] = [
            [dataAssetText("Ghost", {}), `Data asset "${MISSING_PATH}": the resource type "Ghost" is not registered`],
            [dataAssetText("Focus", {target: null}), `Data asset "${MISSING_PATH}": Focus has entity fields, which a data asset cannot hold`],
            [dataAssetText("Score", {pionts: 3}), `Data asset "${MISSING_PATH}": Score has no field "pionts"`],
            [dataAssetText("Score", {points: 1.5}), `Scene field ${MISSING_PATH} Score.points: expected a whole number, got 1.5`],
        ];
        for (const [text, message] of refused) {
            files.set(MISSING_PATH, text);
            expect(() => assets.load(MISSING_PATH)).toThrow(message);
        }
        for (const save of [serializeDataAsset, encodeDataAssetFields]) expect(() => save(schemas, new Focus())).toThrow("Focus has entity fields");
        expect(() => serializeDataAsset(schemas, new Unregistered())).toThrow("Unregistered has no registered resource schema");
    });

    test("in report mode, keys the schema lost are dropped, keys it gained keep their defaults, and both are listed per path", () => {
        const {files, assets} = setup({schemaChanges: "report"});
        files.set(TUNING_PATH, dataAssetText("Tuning", {speed: SAVED_SPEED, retired: 1, waves: [2], spread: {min: 1, max: 2, width: 3}}));
        const reported: DataAssetSchemaChanges[] = [];
        assets.onSchemaChanged.add(report => reported.push(report));
        const tuning = assets.load(TUNING_PATH, Tuning);
        expect([tuning.speed, tuning.limit, tuning.waves, tuning.spread.min, tuning.spread.max]).toEqual([SAVED_SPEED, undefined, [2], 1, 2]);
        expect("retired" in tuning).toBe(false);
        const changes = [
            {typeName: "Range", addedKeys: [], removedKeys: ["width"]},
            {typeName: "Tuning", addedKeys: ["limit"], removedKeys: ["retired"]},
        ];
        expect([assets.schemaChangesOf(TUNING_PATH), assets.schemaChangeReports(), reported]).toEqual([changes, [{path: TUNING_PATH, changes}], [{path: TUNING_PATH, changes}]]);
        expect(describeSchemaChange(changes[1])).toBe("Tuning changed: new fields limit start at their defaults; removed fields retired were dropped");
        files.set(TUNING_PATH, dataAssetText("Tuning", {speed: RELOADED_SPEED, limit: null, waves: [], spread: {min: 0, max: 1}}));
        assets.reload(TUNING_PATH);
        expect([tuning.speed, assets.schemaChangesOf(TUNING_PATH), assets.schemaChangeReports()]).toEqual([RELOADED_SPEED, [], []]);
    });

    test("DataAssets, PrefabSpawner and SceneLoader say what creates them when a world makes one by itself", () => {
        const resources = new World({platform: new MemoryPlatform()}).resources;
        expect(() => resources.getOrCreate(DataAssets)).toThrow("create it with dataAssetsOf(world, registry)");
        expect(() => resources.getOrCreate(PrefabSpawner)).toThrow("create it with prefabSpawnerOf(world, registry, assets)");
        expect(() => resources.getOrCreate(SceneLoader)).toThrow("SceneLoader comes from a SceneManager");
    });

    test("a scene manager hands its schema change policy to the DataAssets it creates", () => {
        const world = new World({platform: new MemoryPlatform()});
        new SceneManager(world, engineRegistry(), {schemaChanges: "report"});
        expect(world.resources.get(DataAssets).schemaChanges).toBe("report");
    });

    test("reload writes the file's values into the cached instance and announces it", () => {
        const {files, assets} = setup();
        const tuning = assets.load(TUNING_PATH, Tuning);
        const reloads: DataAssetReloaded[] = [];
        assets.onReloaded.add(reload => reloads.push(reload));
        files.set(TUNING_PATH, dataAssetText("Tuning", {speed: RELOADED_SPEED, waves: [2, 3]}));
        expect(assets.reload(TUNING_PATH)).toBe(tuning);
        expect([tuning.speed, tuning.limit, tuning.waves, tuning.spread.max]).toEqual([RELOADED_SPEED, undefined, [2, 3], 1]);
        expect(reloads).toEqual([{path: TUNING_PATH, asset: tuning}]);
        expect(assets.reload(MISSING_PATH)).toBeUndefined();
    });

    test("a reload that fails to decode leaves the instance as it was", () => {
        const {files, assets} = setup();
        const tuning = assets.load(TUNING_PATH, Tuning);
        files.set(TUNING_PATH, dataAssetText("Tuning", {speed: RELOADED_SPEED, waves: ["x"]}));
        expect(() => assets.reload(TUNING_PATH)).toThrow("waves[0]: expected a whole number");
        expect(tuning.speed).toBe(SAVED_SPEED);
        files.set(TUNING_PATH, dataAssetText("Score", {}));
        expect(() => assets.reload(TUNING_PATH)).toThrow(`Data asset "${TUNING_PATH}": expected a Tuning, but the file now holds a Score`);
    });

    test("serializeDataAsset writes the document the loader reads back", () => {
        const {files, assets, schemas} = setup();
        const tuning = assets.load(TUNING_PATH, Tuning);
        tuning.waves = [4, 5];
        const text = serializeDataAsset(schemas, tuning);
        expect(text.startsWith(`{\n  "format": "${DATA_ASSET_FORMAT}",\n`) && text.endsWith("}\n")).toBe(true);
        expect(JSON.parse(text)).toEqual({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: "Tuning", fields: {speed: SAVED_SPEED, limit: "Infinity", waves: [4, 5], spread: {min: 0, max: 4}}});
        files.set(MISSING_PATH, text);
        expect(assets.load(MISSING_PATH, Tuning).waves).toEqual([4, 5]);
        expect(encodeDataAssetFields(schemas, tuning)).toEqual(JSON.parse(text).fields);
    });

    test("a document needs a type name and may leave its fields out", () => {
        const document = {format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION};
        expect(() => parseDataAssetDocument({...document, type: ""})).toThrow("type must be a resource type name");
        expect(parseDataAssetDocument({...document, type: "Score"}).fields).toEqual({});
    });

    test("a component's data asset field shares the loaded instance and saves its path", () => {
        const {world, schemas, assets} = setup();
        const tuning = assets.load(TUNING_PATH, Tuning);
        const loaded = new SceneManager(world, schemas).loadDocument(sceneOf({components: {Spawner: {tuning: {path: TUNING_PATH}}}}));
        const spawner = world.entityManager.getComponent<Spawner>(loaded.entities[0], Spawner)!;
        expect(spawner.tuning).toBe(tuning);
        expect(serializeWorld(world, schemas).document.entities[0].components.Spawner).toEqual({tuning: {path: TUNING_PATH}});
        spawner.tuning = new Tuning();
        expect(serializeWorld(world, schemas).report.unsavedAssets).toEqual(["entities[0].components.Spawner.tuning"]);
    });

    test("reading a required resource nobody loaded names the type and the manifest", () => {
        expect(() => setup().world.resources.get(Score)).toThrow(`The required resource Score was not loaded: list it under "resources" in jsengine.project.json`);
    });
});

import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import {FrameLoopSettings, Resource, System, UNCAPPED_RENDER_RATE} from "../../../engine/core";
import type {Entity} from "../../../engine/core";
import {NULL_ENTITY} from "../../../engine/core/entity";
import {
    DATA_ASSET_FORMAT,
    DATA_ASSET_VERSION,
    dataAssetsOf,
    parseSceneDocument,
    resourceSchema,
    SCENE_DOCUMENT_FORMAT,
    SCENE_DOCUMENT_VERSION,
    UNIT_CUBE_MESH_PATH,
} from "../../../engine/scene";
import type {SceneDocument} from "../../../engine/scene";
import {ask, disposeEditorWorlds, editorWorld, failureOf, framesPass} from "./editorServiceTestHarness";
import type {Harnessed} from "./editorServiceTestHarness";

const TUNING_PATH = "data/swarm.tuning.asset.json";
const FILE_SPEED = 5;
const LIVE_SPEED = 8;
const START_SCORE = 3;
const EDITED_SCORE = 11;
const SCENE_SPEED = 9;
const SCENE_VALUE = 5;
const DEFAULT_POINTS = 0;
const PLAY_VALUE = 4;

class Tuning extends Resource {
    public static readonly schema = resourceSchema(Tuning, "Tuning").number("speed").list("waves", {kind: "integer"}).build();
    public speed = 1;
    public waves: number[] = [];
}

class Score extends Resource {
    public static readonly schema = resourceSchema(Score, "Score").integer("points").entity("leader").build();
    public points = 0;
    public leader: Entity = NULL_ENTITY;
}

class Unplaced extends Resource {
    public static readonly schema = resourceSchema(Unplaced, "Unplaced").number("value").build();
    public value = 0;
}

const TUNING_TEXT = JSON.stringify({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: "Tuning", fields: {speed: FILE_SPEED, waves: [1, 2]}});

class UnplacedPlaySystem extends System {
    public onUpdate(): void {
        this.world.resources.getOrCreate(Unplaced).value = PLAY_VALUE;
    }
}

afterEach(disposeEditorWorlds);

function failed(op: string, reason: string): string {
    return `Editor request "${op}" failed: ${reason}`;
}

function sceneText(resources?: SceneDocument["resources"]): string {
    const document: SceneDocument = {format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: []};
    if (resources !== undefined) document.resources = resources;
    return JSON.stringify(document);
}

async function editedSceneIds(harnessed: Harnessed): Promise<{readonly active: number, readonly edited: readonly number[]}> {
    const listed = await ask(harnessed, {op: "listEntities"});
    return {active: listed.activeSceneId, edited: listed.editedSceneIds};
}

function settingsWorld(): Harnessed {
    const harnessed = editorWorld(world => {
        const score = new Score();
        score.points = START_SCORE;
        world.resources.insert(score);
    }, {
        files: {[TUNING_PATH]: TUNING_TEXT},
        register: registry => registry.registerResourceClasses([Tuning, Score, Unplaced]),
    });
    harnessed.world.resources.insert(dataAssetsOf(harnessed.world, harnessed.registry).load(TUNING_PATH, Tuning));
    return harnessed;
}

describe("editor settings and resources", () => {
    test("listSettings names the resources the world holds", async () => {
        const harnessed = settingsWorld();
        const listed = await ask(harnessed, {op: "listSettings"});
        expect(listed.resources).toEqual([
            {typeName: "ActiveScene", dataAssetPath: null},
            {typeName: "Tuning", dataAssetPath: TUNING_PATH},
            {typeName: "Score", dataAssetPath: null},
        ]);
    });

    test("describeAssetTypes lists every asset type with its suffixes and marks data asset types", async () => {
        const harnessed = settingsWorld();
        const {assetTypes} = await ask(harnessed, {op: "describeAssetTypes"});
        expect(assetTypes.find(type => type.name === "mesh")).toEqual({name: "mesh", fileSuffixes: [".obj"], builtInPaths: [UNIT_CUBE_MESH_PATH], dataAsset: false});
        expect(assetTypes.find(type => type.name === "prefab")).toEqual({name: "prefab", fileSuffixes: [".prefab.json"], builtInPaths: [], dataAsset: false});
        expect(assetTypes.find(type => type.name === "Tuning")).toEqual({name: "Tuning", fileSuffixes: [".asset.json"], builtInPaths: [], dataAsset: true});
    });

    test("getResource encodes the fields and names a missing or unregistered resource", async () => {
        const harnessed = settingsWorld();
        expect(await ask(harnessed, {op: "getResource", typeName: "Tuning"})).toEqual({typeName: "Tuning", dataAssetPath: TUNING_PATH, fields: {speed: FILE_SPEED, waves: [1, 2]}});
        expect((await ask(harnessed, {op: "getResource", typeName: "Score"})).fields).toEqual({points: START_SCORE, leader: null});
        expect(await failureOf(ask(harnessed, {op: "getResource", typeName: "Unplaced"}))).toBe(failed("getResource", "The world holds no Unplaced resource"));
        expect(await failureOf(ask(harnessed, {op: "getResource", typeName: "Ghost"}))).toBe(failed("getResource", `No resource type named "Ghost" is registered`));
    });

    test("setResourceField works during play; stopping restores the values from before play", async () => {
        const harnessed = settingsWorld();
        const tuning = harnessed.world.resources.get(Tuning);
        await ask(harnessed, {op: "setMode", mode: "play"});
        expect(await ask(harnessed, {op: "setResourceField", typeName: "Tuning", key: "speed", value: LIVE_SPEED})).toEqual({value: LIVE_SPEED});
        expect(await ask(harnessed, {op: "setResourceField", typeName: "Tuning", key: "waves", value: [4, 5, 6]})).toEqual({value: [4, 5, 6]});
        expect([tuning.speed, tuning.waves]).toEqual([LIVE_SPEED, [4, 5, 6]]);
        expect(await failureOf(ask(harnessed, {op: "setResourceField", typeName: "Tuning", key: "waves", value: [1.5]}))).toBe(failed("setResourceField", "Scene field Tuning.waves[0]: expected a whole number, got 1.5"));
        expect(await failureOf(ask(harnessed, {op: "setResourceField", typeName: "Tuning", key: "sped", value: 1}))).toBe(failed("setResourceField", `Tuning has no field "sped"`));

        await ask(harnessed, {op: "setMode", mode: "paused"});
        await ask(harnessed, {op: "setResourceField", typeName: "Score", key: "points", value: 9});
        expect(harnessed.world.resources.get(Score).points).toBe(9);

        await ask(harnessed, {op: "setMode", mode: "edit"});
        expect(harnessed.world.resources.get(Tuning)).toBe(tuning);
        expect([tuning.speed, tuning.waves]).toEqual([FILE_SPEED, [1, 2]]);
        expect(harnessed.world.resources.get(Score).points).toBe(START_SCORE);
    });

    test("stopping removes a resource that play created; pausing keeps it", async () => {
        const harnessed = editorWorld(world => {
            world.getOrCreateSystem(UnplacedPlaySystem);
            const score = new Score();
            score.points = START_SCORE;
            world.resources.insert(score);
        }, {register: registry => registry.registerResourceClasses([Score, Unplaced]), gameplaySystems: [UnplacedPlaySystem]});
        await framesPass(harnessed);
        expect(harnessed.world.resources.tryGet(Unplaced)).toBeUndefined();

        await ask(harnessed, {op: "setMode", mode: "play"});
        expect(await framesPass(harnessed)).toBe(true);
        expect(harnessed.world.resources.get(Unplaced).value).toBe(PLAY_VALUE);
        await ask(harnessed, {op: "setMode", mode: "paused"});
        expect(harnessed.world.resources.get(Unplaced).value).toBe(PLAY_VALUE);

        await ask(harnessed, {op: "setMode", mode: "edit"});
        expect(harnessed.world.resources.tryGet(Unplaced)).toBeUndefined();
        expect(harnessed.world.resources.get(Score).points).toBe(START_SCORE);
    });

    test("saveScene leaves out resources loaded from a data asset and keeps the others", async () => {
        const harnessed = settingsWorld();
        const saved = parseSceneDocument((await ask(harnessed, {op: "saveScene"})).sceneText);
        expect(Object.keys(saved.resources ?? {})).toEqual(["Score"]);
        expect(saved.resources?.Score).toEqual({points: START_SCORE, leader: null});
    });

    test("FrameLoopSettings describes its rates as uncapped numbers and accepts Infinity", async () => {
        const harnessed = settingsWorld();
        const described = await ask(harnessed, {op: "describeSchemas"});
        const loop = described.resources.find(resource => resource.typeName === "FrameLoopSettings")!;
        expect(loop.category).toBe("Settings");
        expect(loop.fields.filter(field => field.kind === "number" && field.uncapped === true).map(field => field.key)).toEqual(["renderRate", "cpuRenderRateLimit"]);
        const settings = harnessed.world.resources.insert(new FrameLoopSettings());
        const {value} = await ask(harnessed, {op: "setResourceField", typeName: "FrameLoopSettings", key: "renderRate", value: "Infinity"});
        expect(value).toBe("Infinity");
        expect(settings.renderRate).toBe(UNCAPPED_RENDER_RATE);
    });
});

describe("editing resources while editing", () => {
    test("a field edit applies at once, marks the active scene edited and is saved with it", async () => {
        const harnessed = settingsWorld();
        expect((await editedSceneIds(harnessed)).edited).toEqual([]);
        expect(await ask(harnessed, {op: "setResourceField", typeName: "Score", key: "points", value: EDITED_SCORE})).toEqual({value: EDITED_SCORE});
        expect(harnessed.world.resources.get(Score).points).toBe(EDITED_SCORE);
        const {active, edited} = await editedSceneIds(harnessed);
        expect(edited).toEqual([active]);
        const saved = parseSceneDocument((await ask(harnessed, {op: "saveScene"})).sceneText);
        expect(saved.resources?.Score).toEqual({points: EDITED_SCORE, leader: null});
    });

    test("a resource loaded from a data asset is not edited in the world, which would not save it", async () => {
        const harnessed = settingsWorld();
        expect(await failureOf(ask(harnessed, {op: "setResourceField", typeName: "Tuning", key: "speed", value: LIVE_SPEED})))
            .toBe(failed("setResourceField", `Tuning is loaded from the data asset ${TUNING_PATH}; while editing, change it in that file, which the scene does not save`));
        expect(harnessed.world.resources.get(Tuning).speed).toBe(FILE_SPEED);
        expect((await editedSceneIds(harnessed)).edited).toEqual([]);
    });

    test("addResource creates a registered resource with its defaults or the given fields and marks the scene edited", async () => {
        const harnessed = settingsWorld();
        expect(await ask(harnessed, {op: "addResource", typeName: "Unplaced"})).toEqual({typeName: "Unplaced", dataAssetPath: null, fields: {value: 0}});
        expect(harnessed.world.resources.get(Unplaced).value).toBe(0);
        const {active, edited} = await editedSceneIds(harnessed);
        expect(edited).toEqual([active]);
        expect(await failureOf(ask(harnessed, {op: "addResource", typeName: "Unplaced"}))).toBe(failed("addResource", "The world already holds a Unplaced resource"));
        expect(await failureOf(ask(harnessed, {op: "addResource", typeName: "Ghost"}))).toBe(failed("addResource", `No resource type named "Ghost" is registered`));
        await ask(harnessed, {op: "removeResource", typeName: "Unplaced"});
        expect((await ask(harnessed, {op: "addResource", typeName: "Unplaced", fields: {value: SCENE_VALUE}})).fields).toEqual({value: SCENE_VALUE});
        await ask(harnessed, {op: "removeResource", typeName: "Unplaced"});
        expect(await failureOf(ask(harnessed, {op: "addResource", typeName: "Unplaced", fields: {count: 1}}))).toBe(failed("addResource", `Unplaced has no field "count"`));
        expect(harnessed.world.resources.tryGet(Unplaced)).toBeUndefined();
    });

    test("removeResource drops the resource from the world and the saved scene, but not one loaded from a data asset", async () => {
        const harnessed = settingsWorld();
        expect(await ask(harnessed, {op: "removeResource", typeName: "Score"})).toEqual({typeName: "Score", dataAssetPath: null, fields: {points: START_SCORE, leader: null}});
        expect(harnessed.world.resources.tryGet(Score)).toBeUndefined();
        expect(parseSceneDocument((await ask(harnessed, {op: "saveScene"})).sceneText).resources).toBeUndefined();
        expect(await failureOf(ask(harnessed, {op: "removeResource", typeName: "Tuning"})))
            .toBe(failed("removeResource", `Tuning is loaded from the data asset ${TUNING_PATH}; take it out of the project manifest's resources to remove it`));
        expect(harnessed.world.resources.tryGet(Tuning)).toBeDefined();
    });

    test("adding and removing are refused while the game runs", async () => {
        const harnessed = settingsWorld();
        await ask(harnessed, {op: "setMode", mode: "play"});
        expect(await failureOf(ask(harnessed, {op: "addResource", typeName: "Unplaced"}))).toBe(failed("addResource", "Cannot add a Unplaced resource while the game runs; stop it first"));
        expect(await failureOf(ask(harnessed, {op: "removeResource", typeName: "Score"}))).toBe(failed("removeResource", "Cannot remove the Score resource while the game runs; stop it first"));
    });
});

describe("opening a scene in the editor", () => {
    test("resources a scene or an edit set are reset when the next scene does not list them", async () => {
        const harnessed = settingsWorld();
        const tuning = harnessed.world.resources.get(Tuning);
        const score = harnessed.world.resources.get(Score);
        await ask(harnessed, {op: "loadScene", sceneText: sceneText({Tuning: {speed: SCENE_SPEED}, Unplaced: {value: SCENE_VALUE}})});
        expect([tuning.speed, harnessed.world.resources.get(Unplaced).value]).toEqual([SCENE_SPEED, SCENE_VALUE]);
        await ask(harnessed, {op: "setResourceField", typeName: "Score", key: "points", value: EDITED_SCORE});

        await ask(harnessed, {op: "loadScene", sceneText: sceneText()});
        expect(harnessed.world.resources.get(Tuning)).toBe(tuning);
        expect(tuning.speed).toBe(FILE_SPEED);
        expect(harnessed.world.resources.tryGet(Unplaced)).toBeUndefined();
        expect(harnessed.world.resources.get(Score)).toBe(score);
        expect(score.points).toBe(DEFAULT_POINTS);
    });

    test("a resource the scene lists keeps the scene's values, and one nothing touched keeps its own", async () => {
        const harnessed = settingsWorld();
        await ask(harnessed, {op: "setResourceField", typeName: "Score", key: "points", value: EDITED_SCORE});
        await ask(harnessed, {op: "loadScene", sceneText: sceneText({Score: {points: SCENE_VALUE, leader: null}})});
        expect(harnessed.world.resources.get(Score).points).toBe(SCENE_VALUE);

        const untouched = settingsWorld();
        await ask(untouched, {op: "loadScene", sceneText: sceneText()});
        expect(untouched.world.resources.get(Score).points).toBe(START_SCORE);
    });

    test("a removed startup resource comes back with its defaults", async () => {
        const harnessed = settingsWorld();
        await ask(harnessed, {op: "removeResource", typeName: "Score"});
        await ask(harnessed, {op: "loadScene", sceneText: sceneText()});
        expect(harnessed.world.resources.get(Score).points).toBe(DEFAULT_POINTS);
    });

    test("switching tabs removes resources the tab's snapshot lacks, while a plain snapshot import keeps them", async () => {
        const harnessed = settingsWorld();
        const {documentText} = await ask(harnessed, {op: "exportSnapshot"});
        await ask(harnessed, {op: "addResource", typeName: "Unplaced"});
        await ask(harnessed, {op: "importSnapshot", documentText, mode: "edit"});
        expect(harnessed.world.resources.tryGet(Unplaced)).toBeDefined();
        await ask(harnessed, {op: "importSnapshot", documentText, mode: "edit", unlistedResources: "reset"});
        expect(harnessed.world.resources.tryGet(Unplaced)).toBeUndefined();
        expect(harnessed.world.resources.get(Score).points).toBe(START_SCORE);
    });
});

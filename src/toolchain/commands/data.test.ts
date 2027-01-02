import {mkdtempSync, readFileSync, rmSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {BLUEPRINT_FILE_FORMAT, BLUEPRINT_FILE_VERSION, blueprintFileText, parseBlueprintFile} from "../../engine/blueprints/blueprintFile";
import {createProjectSchemaRegistry} from "../../engine/project/projectSchemas";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {DATA_ASSET_FILE_SUFFIX, DATA_ASSET_FORMAT, DATA_ASSET_VERSION, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../../engine/scene";
import {EDITOR_SCHEMAS} from "../../editor/world/editorSchemas";
import {EXIT_SUCCESS, EXIT_USAGE} from "../cliArguments";
import {dataAssetFileText, sceneFileText} from "../projectData/documentTexts";
import {parsedDataAssetDocument, parsedSceneDocument} from "../projectData/projectFiles";
import {SceneDocumentEditor} from "../projectData/sceneEdits";
import {documentPathsUnder} from "../projectDocuments";
import {GENERATED_SCHEMAS_FILE} from "../projectLayout";
import {REPO_ROOT, slashed} from "../repoPaths";
import {cliFailureOf} from "../testing/cliFailures";
import {PrintedOutput} from "../testing/printedOutput";
import {writeFileUnder} from "../testing/projectFixture";
import {dataCommand} from "./data";

const SCENE_PATH = "scenes/main.scene.json";
const PREFAB_PATH = "prefabs/crate.prefab.json";
const ASSET_PATH = "assets/tuning.asset.json";
const DEMO_FOLDER = join(REPO_ROOT, "demo");
const DEMO_PROJECTS = ["2d", "3d", "audio", "swarm", "widgets"];
const TILE_SET_PATH = "assets/tiles.asset.json";
const BLUEPRINT_PATH = "blueprints/mover.blueprint.json";
const LONG_NAME_LENGTH = 500;
const CRLF = "\r\n";
const LF = "\n";
const WORLD_ID = 1;
const PLAYER_ID = 2;
const CAMERA_ID = 3;
const FIRST_WAVE = 3;
const GRUNT_COUNT = 12;
const SPEED = 1.5;
const JSON_INDENT = 2;
const NO_NEXT_ID = 4;

let root = "";
let printed: PrintedOutput;

function writeProjectText(path: string, text: string): void {
    writeFileUnder(root, path, text);
}

function crlfText(value: object): string {
    return JSON.stringify(value, null, JSON_INDENT).split(LF).join(CRLF);
}

function sceneJson(): object {
    return {
        format: SCENE_DOCUMENT_FORMAT,
        version: SCENE_DOCUMENT_VERSION,
        entities: [
            {id: WORLD_ID, name: "world", enabled: true, components: {LocalPosition: {xyz: [0, 0, 0]}, LocalToWorld: {}}},
            {id: PLAYER_ID, name: "player", enabled: true, components: {LocalPosition: {xyz: [1, 2, 0]}, Parent: {entity: WORLD_ID}, LocalToWorld: {}}},
            {id: CAMERA_ID, name: "camera", enabled: true, components: {LocalPosition: {xyz: [0, 0, 0]}, Camera: {nearPlaneDistance: 0.1, farPlaneDistance: 100}, LocalToWorld: {}}},
        ],
    };
}

function assetJson(): object {
    return {
        format: DATA_ASSET_FORMAT,
        version: DATA_ASSET_VERSION,
        type: "Tuning",
        schema: {speed: "number", waves: {firstWave: "integer", enemies: [{name: "string", count: "integer"}]}},
        fields: {speed: SPEED, waves: {firstWave: FIRST_WAVE, enemies: [{name: "grunt", count: GRUNT_COUNT}, {name: "boss", count: 1}]}},
    };
}

function generatedSchemasSource(): string {
    const core = JSON.stringify(slashed(join(REPO_ROOT, "src", "engine", "core")));
    return [
        `import {Resource} from ${core};`,
        "export class Tuning extends Resource {",
        "    public speed = 0;",
        "    public waves = {firstWave: 0, enemies: [] as {name: string, count: number}[]};",
        "}",
        "export const generatedSchemas = [",
        "    {kind: \"resource\", ctor: Tuning, name: \"Tuning\", fields: [",
        "        {key: \"speed\", kind: \"number\"},",
        "        {key: \"waves\", kind: \"struct\", fields: [",
        "            {key: \"firstWave\", kind: \"integer\"},",
        "            {key: \"enemies\", kind: \"list\", element: {kind: \"struct\", fields: [{key: \"name\", kind: \"string\", nullable: false}, {key: \"count\", kind: \"integer\"}]}},",
        "        ]},",
        "    ]},",
        "];",
        "",
    ].join(LF);
}

function projectText(path: string): string {
    return readFileSync(join(root, path), "utf8");
}

function data(op: string, path: string, ...rest: readonly string[]): string[] {
    return [op, join(root, path), ...rest, "--no-generate"];
}

describe("jsengine data", () => {
    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "jsengine-data-"));
        writeProjectText(PROJECT_MANIFEST_FILE, JSON.stringify({name: "Fixture", startScene: SCENE_PATH, resources: [{type: "Tuning", path: ASSET_PATH}]}));
        writeProjectText(GENERATED_SCHEMAS_FILE, generatedSchemasSource());
        writeProjectText(SCENE_PATH, crlfText(sceneJson()));
        writeProjectText(PREFAB_PATH, JSON.stringify(sceneJson(), null, JSON_INDENT) + LF);
        writeProjectText(ASSET_PATH, JSON.stringify(assetJson(), null, JSON_INDENT) + LF);
        printed = new PrintedOutput();
    });

    afterEach(() => {
        printed.restore();
        rmSync(root, {recursive: true, force: true});
    });

    test("set writes the field, keeps the file's line breaks and prints one line", async () => {
        expect(await dataCommand(data("set", SCENE_PATH, "player", "LocalPosition.xyz", "[4,5,6]"))).toBe(EXIT_SUCCESS);
        expect(printed.lines()).toEqual([`${SCENE_PATH}: set 2 player LocalPosition.xyz = [4,5,6] (was [1,2,0])`]);
        const text = projectText(SCENE_PATH);
        expect(text.includes(CRLF)).toBe(true);
        expect(text.endsWith("}")).toBe(true);
        expect(text.split(CRLF).join(LF).includes("\"xyz\": [\n            4,\n            5,\n            6\n          ]")).toBe(true);
    });

    test("setting a field to the value it holds changes no byte", async () => {
        const before = projectText(PREFAB_PATH);
        expect(await dataCommand(data("set", PREFAB_PATH, "camera", "Camera.farPlaneDistance", "100"))).toBe(EXIT_SUCCESS);
        expect(printed.lines()[0].endsWith("(no change)")).toBe(true);
        expect(projectText(PREFAB_PATH)).toBe(before);
    });

    test("--dry-run prints the change and writes nothing; --json prints the result", async () => {
        const before = projectText(SCENE_PATH);
        expect(await dataCommand(data("create-entity", SCENE_PATH, "spawn", "--parent", "world", "--index", "0", "--dry-run", "--json"))).toBe(EXIT_SUCCESS);
        expect(printed.json()).toEqual({
            path: SCENE_PATH,
            op: "create-entity",
            entity: {id: NO_NEXT_ID, name: "spawn"},
            parent: {id: WORLD_ID, name: "world"},
            siblingIndex: 0,
            changed: true,
            written: false,
        });
        expect(projectText(SCENE_PATH)).toBe(before);
    });

    test("a data asset field is set through its schema, nested paths included", async () => {
        expect(await dataCommand(data("set", ASSET_PATH, "waves.enemies.1.count", "4"))).toBe(EXIT_SUCCESS);
        expect(await dataCommand(data("set", ASSET_PATH, "speed", "2"))).toBe(EXIT_SUCCESS);
        expect(printed.lines()).toEqual([`${ASSET_PATH}: set waves.enemies.1.count = 4 (was 1)`, `${ASSET_PATH}: set speed = 2 (was ${SPEED})`]);
        const saved = JSON.parse(projectText(ASSET_PATH)) as {schema: unknown, fields: {speed: number, waves: {enemies: {count: number}[]}}};
        expect(saved.fields.waves.enemies[1].count).toBe(4);
        expect(saved.schema).toEqual((assetJson() as {schema: unknown}).schema);
        expect(projectText(ASSET_PATH).endsWith("}" + LF)).toBe(true);
    });

    test("a wrong kind, an unknown field or a missing item is refused and nothing is written", async () => {
        const before = projectText(ASSET_PATH);
        expect((await cliFailureOf(dataCommand(data("set", ASSET_PATH, "waves.firstWave", "1.5")))).message.includes("expected a whole number, got 1.5")).toBe(true);
        expect((await cliFailureOf(dataCommand(data("set", ASSET_PATH, "wavs", "1")))).message).toBe(`Tuning has no field "wavs"; did you mean waves?`);
        expect((await cliFailureOf(dataCommand(data("set", ASSET_PATH, "waves.enemies.5.count", "1")))).message).toBe(`${ASSET_PATH} waves.enemies has 2 item(s); 5 is past the end`);
        expect((await cliFailureOf(dataCommand(data("set", ASSET_PATH, "waves.enemies.0.cont", "1")))).message).toBe(`waves.enemies.0 has no field "cont"; did you mean count?`);
        expect(projectText(ASSET_PATH)).toBe(before);
    });

    test("a value that is not JSON is taken as a string", async () => {
        expect(await dataCommand(data("set", ASSET_PATH, "waves.enemies.0.name", "runner"))).toBe(EXIT_SUCCESS);
        expect(printed.lines()).toEqual([`${ASSET_PATH}: set waves.enemies.0.name = "runner" (was "grunt")`]);
    });

    test("structural operations run on prefabs too", async () => {
        expect(await dataCommand(data("reparent", PREFAB_PATH, "player", "--root", "--index", "0"))).toBe(EXIT_SUCCESS);
        expect(await dataCommand(data("rename", PREFAB_PATH, "player", "hero"))).toBe(EXIT_SUCCESS);
        expect(await dataCommand(data("add-component", PREFAB_PATH, "hero", "LocalScale", "{\"xyz\": [2, 2, 2]}"))).toBe(EXIT_SUCCESS);
        expect(await dataCommand(data("remove-component", PREFAB_PATH, "camera", "Camera"))).toBe(EXIT_SUCCESS);
        expect(await dataCommand(data("destroy-entity", PREFAB_PATH, "world"))).toBe(EXIT_SUCCESS);
        expect(printed.lines()).toEqual([
            `${PREFAB_PATH}: moved 2 player to the root at sibling index 0`,
            `${PREFAB_PATH}: renamed 2 player to 2 hero`,
            `${PREFAB_PATH}: added LocalScale to 2 hero`,
            `${PREFAB_PATH}: removed Camera from 3 camera`,
            `${PREFAB_PATH}: destroyed 1 world`,
        ]);
        const saved = JSON.parse(projectText(PREFAB_PATH)) as {entities: {id: number, name: string, components: object}[]};
        expect(saved.entities.map(entity => entity.name)).toEqual(["hero", "camera"]);
        expect(saved.entities[0].components).toEqual({LocalPosition: {xyz: [1, 2, 0]}, LocalScale: {xyz: [2, 2, 2]}, LocalToWorld: {}});
    });

    test("set takes several fields, and nothing is saved when one of them is wrong", async () => {
        expect(await dataCommand(data("set", SCENE_PATH, "camera", "LocalPosition.xyz", "[1,1,1]", "Camera.farPlaneDistance", "50"))).toBe(EXIT_SUCCESS);
        expect(printed.lines()).toEqual([`${SCENE_PATH}: set 3 camera LocalPosition.xyz = [1,1,1] (was [0,0,0]); set 3 camera Camera.farPlaneDistance = 50 (was 100)`]);
        const before = projectText(SCENE_PATH);
        expect((await cliFailureOf(dataCommand(data("set", SCENE_PATH, "camera", "Camera.farPlaneDistance", "60", "Camera.farPlan", "1")))).message).toBe(`Camera has no field "farPlan"; did you mean farPlaneDistance?`);
        expect(projectText(SCENE_PATH)).toBe(before);
    });

    test("a long value is cut in the answer, with its length", async () => {
        const name = "x".repeat(LONG_NAME_LENGTH);
        expect(await dataCommand(data("set", ASSET_PATH, "waves.enemies.0.name", name))).toBe(EXIT_SUCCESS);
        expect(printed.lines()[0].length).toBeLessThan(LONG_NAME_LENGTH);
        expect(printed.lines()[0].includes(`… (${LONG_NAME_LENGTH + 2} characters) (was "grunt")`)).toBe(true);
        expect(projectText(ASSET_PATH).includes(name)).toBe(true);
    });

    test("create-entity --components gives the new entity its components in one call", async () => {
        expect(await dataCommand(data("create-entity", SCENE_PATH, "lamp", "--components", `{"LocalPosition": {"xyz": [7,8,9]}, "LocalScale": {}}`))).toBe(EXIT_SUCCESS);
        expect(printed.lines()).toEqual([`${SCENE_PATH}: created 4 lamp at the root with LocalPosition, LocalScale`]);
        const saved = JSON.parse(projectText(SCENE_PATH)) as {entities: {name: string, components: Record<string, object>}[]};
        expect(saved.entities[3].components).toEqual({LocalPosition: {xyz: [7, 8, 9]}, LocalScale: {xyz: [1, 1, 1]}, LocalToWorld: {}});
        expect((await cliFailureOf(dataCommand(data("create-entity", SCENE_PATH, "lamp", "--components", `{"LocalScale": 2}`)))).message.startsWith("LocalScale needs its fields as a JSON object")).toBe(true);
    });

    test("paint changes the tiles of a rectangle by letter or name and says what was there", async () => {
        writeProjectText(TILE_SET_PATH, JSON.stringify({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: "TileSet", fields: {tiles: [{letter: "#", name: "rock"}, {letter: "_", name: "ground"}]}}));
        const tileMap = {tileSet: {path: TILE_SET_PATH}, areas: [{column: 0, row: 0, rows: ["____", "____"]}]};
        writeProjectText(SCENE_PATH, JSON.stringify({...sceneJson(), entities: [{id: WORLD_ID, name: "map", enabled: true, components: {TileMap: tileMap}}, {id: PLAYER_ID, name: "player", enabled: true, components: {}}]}));
        expect(await dataCommand(data("paint", SCENE_PATH, "map", "1,1:2,2", "rock"))).toBe(EXIT_SUCCESS);
        expect(printed.lines()).toEqual([`${SCENE_PATH}: painted 4 of 4 tile(s) of 1 map # rock (was 2 _, 2 .)`]);
        const saved = JSON.parse(projectText(SCENE_PATH)) as {entities: {components: {TileMap: {areas: object[]}}}[]};
        expect(saved.entities[0].components.TileMap.areas).toEqual([{column: 0, row: 0, rows: ["____", "_##_", ".##"]}]);
        const refusals: readonly (readonly [args: readonly string[], message: string])[] = [
            [["map", "1,1", "lava"], `the tile set has no tile "lava"; it has # rock, _ ground, . empty`],
            [["player", "1,1", "#"], "2 player has no TileMap; these have: 1 map"],
            [["map", "1", "#"], `"1" is no place on a tile map; give column,row or column,row:column,row, e.g. 4,5:8,6`],
        ];
        for (const [args, message] of refusals) expect((await cliFailureOf(dataCommand(data("paint", SCENE_PATH, ...args)))).message).toBe(message);
    });

    test("a blueprint node's value and a variable's default are set by name", async () => {
        const graph = {
            format: BLUEPRINT_FILE_FORMAT, version: BLUEPRINT_FILE_VERSION, component: {name: "Mover", category: "Game", requires: [], includeDisabled: false},
            variables: [{name: "speed", type: "number", default: 1}], nodes: [{id: "say", type: "debug.print", at: [0, 0], values: {value: "hi"}}], links: [], functions: [],
        };
        writeProjectText(BLUEPRINT_PATH, blueprintFileText(parseBlueprintFile(graph)));
        expect(await dataCommand(data("set", BLUEPRINT_PATH, "say.value", "bye", "variables.speed", "3"))).toBe(EXIT_SUCCESS);
        expect(printed.lines()).toEqual([`${BLUEPRINT_PATH}: set say.value = "bye" (was "hi"); set variables.speed = 3 (was 1)`]);
        const saved = parseBlueprintFile(projectText(BLUEPRINT_PATH));
        expect([saved.nodes[0].values, saved.variables[0].default]).toEqual([{value: "bye"}, 3]);
        expect((await cliFailureOf(dataCommand(data("set", BLUEPRINT_PATH, "sya.value", "x")))).message).toBe(`${BLUEPRINT_PATH} has no node for "sya.value"; give <node>.<key> or variables.<name>; did you mean say?`);
    });

    test("operations and their arguments are checked", async () => {
        expect((await cliFailureOf(dataCommand([]))).message.includes("needs an operation first")).toBe(true);
        expect((await cliFailureOf(dataCommand(["move"]))).message.includes(`unknown data operation "move"`)).toBe(true);
        expect((await cliFailureOf(dataCommand(data("rename", ASSET_PATH, "a", "b")))).message).toBe("jsengine data rename edits scenes and prefabs; data assets take set only");
        expect((await cliFailureOf(dataCommand(data("reparent", SCENE_PATH, "player", "camera", "--root")))).message.includes("not both")).toBe(true);
        expect((await cliFailureOf(dataCommand(data("reparent", SCENE_PATH, "player")))).message.includes("needs a new parent, or --root")).toBe(true);
        expect((await cliFailureOf(dataCommand(data("rename", SCENE_PATH, "player", "hero", "--index", "1")))).message).toBe("--index applies to data create-entity and reparent only; drop it");
        expect((await cliFailureOf(dataCommand(data("create-entity", SCENE_PATH, "x", "--index", "-1")))).exitCode).toBe(EXIT_USAGE);
        expect((await cliFailureOf(dataCommand(data("set", SCENE_PATH, "player", "LocalPosition.xyz")))).message.endsWith("give a value after every field")).toBe(true);
        expect((await cliFailureOf(dataCommand(["set", join(root, PROJECT_MANIFEST_FILE)]))).message.includes("is none of them")).toBe(true);
    });
});

describe("jsengine data writes the editor's format", () => {
    test("every demo scene, prefab and data asset reads and writes back byte for byte", () => {
        const registry = createProjectSchemaRegistry({hostSchemas: EDITOR_SCHEMAS});
        const documents = DEMO_PROJECTS.flatMap(project => {
            const folder = join(DEMO_FOLDER, project);
            return documentPathsUnder(folder).map(projectPath => ({folder, path: join(folder, projectPath), projectPath}));
        });
        const changed = documents.filter(file => {
            const original = readFileSync(file.path, "utf8");
            const text = file.projectPath.endsWith(DATA_ASSET_FILE_SUFFIX)
                ? dataAssetFileText(original, parsedDataAssetDocument(file, original))
                : sceneFileText(original, new SceneDocumentEditor(parsedSceneDocument(file, original), {registry, projectFolder: file.folder, documentLabel: file.projectPath}).edited());
            return text !== original;
        });
        expect(changed.map(file => file.projectPath)).toEqual([]);
        expect(documents.length > DEMO_PROJECTS.length).toBe(true);
    });
});

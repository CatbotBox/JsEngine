import {mkdtempSync, rmSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {DATA_ASSET_FORMAT, DATA_ASSET_VERSION, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../../engine/scene";
import {EXIT_SUCCESS} from "../cliArguments";
import {REPO_ROOT} from "../repoPaths";
import type {UnorderedSystemsReport} from "../projectData/unorderedSystemsReport";
import {cliFailureOf, usageErrorOf} from "../testing/cliFailures";
import {PrintedOutput} from "../testing/printedOutput";
import {writeFileUnder} from "../testing/projectFixture";
import {inspectCommand} from "./inspect";

const SCENE_PATH = "scenes/main.scene.json";
const PREFAB_PATH = "prefabs/crate.prefab.json";
const ASSET_PATH = "assets/tuning.asset.json";
const DEMO_2D = join(REPO_ROOT, "demo", "2d");
const DEMO_2D_SCENE = join(DEMO_2D, "scenes", "main.scene.json");
const WORLD_ID = 1;
const PLAYER_ID = 2;
const ENEMY_ID = 3;
const STRAY_PLAYER_ID = 4;
const FIRST_SIBLING = 0;
const SECOND_SIBLING = 1;
const HEALTH_POINTS = 7;
const FIRST_WAVE = 3;
const GRUNT_COUNT = 12;
const SERVER_PORT = 7000;
const CROSS2_ID = 4;
const CROSS2_PARENT_ID = 3;
const CROSS2_XYZ: readonly number[] = [-5, -10, 0];

let root = "";
let printed: PrintedOutput;

function writeProjectFile(path: string, value: object): void {
    writeFileUnder(root, path, JSON.stringify(value));
}

function sceneJson(): object {
    return {
        format: SCENE_DOCUMENT_FORMAT,
        version: SCENE_DOCUMENT_VERSION,
        entities: [
            {id: WORLD_ID, name: "world", enabled: true, components: {LocalPosition: {xyz: [0, 0, 0]}}},
            {id: PLAYER_ID, name: "player", enabled: true, siblingIndex: SECOND_SIBLING, components: {Parent: {entity: WORLD_ID}, Health: {points: HEALTH_POINTS}}},
            {id: ENEMY_ID, name: "enemy", enabled: true, siblingIndex: FIRST_SIBLING, components: {Parent: {entity: WORLD_ID}}},
            {id: STRAY_PLAYER_ID, name: "player", enabled: false, components: {}},
        ],
        resources: {PhysicsSettings: {}},
    };
}

function assetJson(): object {
    return {
        format: DATA_ASSET_FORMAT,
        version: DATA_ASSET_VERSION,
        type: "Tuning",
        fields: {waves: {firstWave: FIRST_WAVE, enemies: [{name: "grunt", count: GRUNT_COUNT}, {name: "boss", count: 1}]}},
    };
}

function fixtureArgs(subject: string, path: string, ...rest: readonly string[]): string[] {
    return [subject, join(root, path), ...rest];
}

describe("jsengine inspect", () => {
    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "jsengine-inspect-"));
        writeProjectFile(PROJECT_MANIFEST_FILE, {
            name: "Fixture",
            startScene: SCENE_PATH,
            resources: [{type: "Tuning", path: ASSET_PATH}],
            targets: {terminal: {}, server: {port: SERVER_PORT}},
            systems: {include: ["SpinSystem"], exclude: []},
        });
        writeProjectFile(SCENE_PATH, sceneJson());
        writeProjectFile(PREFAB_PATH, sceneJson());
        writeProjectFile(ASSET_PATH, assetJson());
        printed = new PrintedOutput();
    });

    afterEach(() => {
        printed.restore();
        rmSync(root, {recursive: true, force: true});
    });

    test("scene prints the entity tree in sibling order, without Parent, then the scene's resources", async () => {
        expect(await inspectCommand(fixtureArgs("scene", SCENE_PATH))).toBe(EXIT_SUCCESS);
        expect(printed.lines()).toEqual([
            "1 world: LocalPosition",
            "  3 enemy",
            "  2 player: Health",
            "4 player [disabled]",
            "resources: PhysicsSettings",
        ]);
    });

    test("prefab prints the same tree as JSON, finding its project from the file", async () => {
        expect(await inspectCommand(["prefab", "--json", join(root, PREFAB_PATH)])).toBe(EXIT_SUCCESS);
        const shown = printed.json() as {path: string, entities: {id: number, components: string[], children: {id: number}[]}[], resources: string[]};
        expect(shown.path).toBe(PREFAB_PATH);
        expect(shown.entities.map(entity => entity.id)).toEqual([WORLD_ID, STRAY_PLAYER_ID]);
        expect(shown.entities[0].children.map(child => child.id)).toEqual([ENEMY_ID, PLAYER_ID]);
        expect(shown.resources).toEqual(["PhysicsSettings"]);
    });

    test("a file given relative to --project resolves inside it", async () => {
        expect(await inspectCommand(["scene", SCENE_PATH, "--project", root])).toBe(EXIT_SUCCESS);
        expect(printed.lines()[0]).toBe("1 world: LocalPosition");
    });

    test("asset prints the type and every field", async () => {
        expect(await inspectCommand(fixtureArgs("asset", ASSET_PATH))).toBe(EXIT_SUCCESS);
        expect(printed.lines()).toEqual([
            "Tuning",
            "  waves",
            `    firstWave: ${FIRST_WAVE}`,
            `    enemies: [{"name":"grunt","count":${GRUNT_COUNT}},{"name":"boss","count":1}]`,
        ]);
    });

    test("asset prints one field path, list items by index", async () => {
        expect(await inspectCommand(fixtureArgs("asset", ASSET_PATH, "waves.enemies.0"))).toBe(EXIT_SUCCESS);
        expect(printed.lines()).toEqual([`waves.enemies.0: {"name":"grunt","count":${GRUNT_COUNT}}`]);
    });

    test("asset --json prints the value at the path", async () => {
        expect(await inspectCommand(fixtureArgs("asset", ASSET_PATH, "waves.firstWave", "--json"))).toBe(EXIT_SUCCESS);
        expect(printed.json()).toEqual({path: ASSET_PATH, type: "Tuning", field: "waves.firstWave", value: FIRST_WAVE});
    });

    test("an unknown, shared or misplaced name is refused, naming close matches or what to give instead", async () => {
        const refusals: readonly (readonly [args: readonly string[], message: string])[] = [
            [fixtureArgs("scene", SCENE_PATH, "player"), `has 2 entities named "player" (ids ${PLAYER_ID}, ${STRAY_PLAYER_ID})`],
            [fixtureArgs("scene", SCENE_PATH, "enemmy"), `has no entity named or numbered "enemmy"; did you mean enemy?`],
            [fixtureArgs("scene", "scenes/mian.scene.json"), "does not exist; did you mean"],
            [fixtureArgs("asset", SCENE_PATH), "is not a .asset.json file"],
            [fixtureArgs("scene", SCENE_PATH, "player", "--find", "x"), "--find applies to inspect scene <file> only; drop it"],
            [fixtureArgs("asset", ASSET_PATH, "waves.enemis"), `${ASSET_PATH} waves has no field "enemis"; did you mean enemies?`],
            [fixtureArgs("asset", ASSET_PATH, "waves.enemies.5"), `${ASSET_PATH} waves.enemies has 2 item(s); 5 is past the end`],
            [fixtureArgs("asset", ASSET_PATH, "waves..count"), "waves..count"],
            [[], "needs what to inspect first"],
            [["scenes"], `unknown inspect subject "scenes"`],
            [["project", "extra", "--project", root], `jsengine inspect project takes no names; drop "extra"`],
            [["project", "--backend", "cells", "--project", root], "--backend applies to inspect systems only; drop it"],
        ];
        for (const [args, message] of refusals) {
            const refusal = await usageErrorOf(inspectCommand(args));
            expect([refusal, refusal.includes(message)]).toEqual([refusal, true]);
        }
    });

    test("project summarises the manifest and lists the project's documents", async () => {
        expect(await inspectCommand(["project", "--project", root])).toBe(EXIT_SUCCESS);
        expect(printed.lines()).toEqual([
            "name: Fixture",
            `startScene: ${SCENE_PATH}`,
            "resources",
            `  Tuning ${ASSET_PATH}`,
            `targets: terminal backend=cells, server port=${SERVER_PORT}`,
            "systems include: SpinSystem",
            "scenes/*.scene.json: main",
            "prefabs/*.prefab.json: crate",
        ]);
    });

    test("an entity's fields show only what differs from the schema defaults, unless --full", async () => {
        expect(await inspectCommand(["scene", DEMO_2D_SCENE, "cross2", "--no-generate"])).toBe(EXIT_SUCCESS);
        const changed = printed.lines();
        expect(changed[0]).toBe(`${CROSS2_ID} cross2`);
        expect(changed.includes(`    xyz: ${JSON.stringify(CROSS2_XYZ)}`)).toBe(true);
        expect(changed.includes(`    entity: ${CROSS2_PARENT_ID}`)).toBe(true);
        expect(changed.some(line => line.startsWith("  defaults only: ") && line.includes("RandomizeTint"))).toBe(true);
        expect(changed.some(line => line.includes("opacity"))).toBe(false);
        printed.clear();
        expect(await inspectCommand(["scene", DEMO_2D_SCENE, String(CROSS2_ID), "--full", "--no-generate"])).toBe(EXIT_SUCCESS);
        expect(printed.lines().some(line => line.includes("opacity"))).toBe(true);
    });

    test("one component or field of an entity shows alone, its defaults filled in", async () => {
        expect(await inspectCommand(["scene", DEMO_2D_SCENE, "cross2", "LocalPosition.xyz", "--no-generate"])).toBe(EXIT_SUCCESS);
        expect(printed.lines()).toEqual([`LocalPosition.xyz: ${JSON.stringify(CROSS2_XYZ)}`]);
        const refusal = await usageErrorOf(inspectCommand(["scene", DEMO_2D_SCENE, "cross2", "LocalPositon", "--no-generate"]));
        expect(refusal).toBe(`${CROSS2_ID} cross2 has no LocalPositon; did you mean LocalPosition?`);
    });

    test("scene --find keeps the entities with that text and their parents", async () => {
        expect(await inspectCommand(fixtureArgs("scene", SCENE_PATH, "--find", "health"))).toBe(EXIT_SUCCESS);
        expect(printed.lines()).toEqual(["1 world: LocalPosition", "  2 player: Health"]);
        expect(await usageErrorOf(inspectCommand(fixtureArgs("scene", SCENE_PATH, "--find", "wheel")))).toBe(`${SCENE_PATH} has no entity whose name or components contain "wheel"`);
    });

    test("asset --find prints the paths of fields and texts, and a range prints some items of a list", async () => {
        expect(await inspectCommand(fixtureArgs("asset", ASSET_PATH, "--find", "boss"))).toBe(EXIT_SUCCESS);
        expect(printed.lines()).toEqual([`waves.enemies.1.name: "boss"`]);
        printed.clear();
        expect(await inspectCommand(fixtureArgs("asset", ASSET_PATH, "--find", "firstW"))).toBe(EXIT_SUCCESS);
        expect(printed.lines()).toEqual([`waves.firstWave: ${FIRST_WAVE}`]);
        printed.clear();
        expect(await inspectCommand(fixtureArgs("asset", ASSET_PATH, "waves.enemies.1-1"))).toBe(EXIT_SUCCESS);
        expect(printed.lines()).toEqual(["waves.enemies.1-1", `  1: {"name":"boss","count":1}`]);
    });

    test("schemas lists names by category, a category or part of a name with fields, and describes named types with kinds and defaults", async () => {
        expect(await inspectCommand(["schemas", "--project", DEMO_2D, "--no-generate"])).toBe(EXIT_SUCCESS);
        const summary = printed.lines();
        expect(summary.some(line => line.startsWith("component [Camera]: ") && line.includes("PanCamera"))).toBe(true);
        expect(summary.some(line => line.startsWith("resource: ") && line.includes("Demo2dConfig"))).toBe(true);
        printed.clear();
        expect(await inspectCommand(["schemas", "camera", "--project", DEMO_2D, "--no-generate"])).toBe(EXIT_SUCCESS);
        expect(printed.lines().some(line => line.includes("stepXUnits"))).toBe(true);
        printed.clear();
        expect(await inspectCommand(["schemas", "PanCamera", "Demo2dConfig", "--project", DEMO_2D, "--no-generate"])).toBe(EXIT_SUCCESS);
        const detail = printed.lines();
        expect(detail.slice(0, 3)).toEqual(["component PanCamera [Camera]", "  stepXUnits: number = 1", "  stepYUnits: number = 1"]);
        expect(detail.includes("  randomSeed: integer? = null")).toBe(true);
        expect(detail.includes("  pixelBurst: asset<ParticleEffect> = null")).toBe(true);
    });

    test("an unknown schema names close matches", async () => {
        const failure = await cliFailureOf(inspectCommand(["schemas", "PanCamra", "--project", DEMO_2D, "--no-generate"]));
        expect(failure.message.includes(`no component, resource or named type "PanCamra"; did you mean PanCamera?`)).toBe(true);
    });

    test("systems starts the project headless and prints its update order", async () => {
        expect(await inspectCommand(["systems", "--project", DEMO_2D, "--no-generate", "--json"])).toBe(EXIT_SUCCESS);
        const shown = printed.json() as {backend: string, systems: {name: string, systems?: {name: string}[]}[]};
        expect(shown.backend).toBe("cells");
        const beforeTranslation = shown.systems.find(system => system.name === "BeforeTranslationSystemGroup");
        expect(beforeTranslation?.systems?.some(system => system.name === "PanCameraSystem")).toBe(true);
        expect(shown.systems.findIndex(system => system.name === "BeforeTranslationSystemGroup"))
            .toBeLessThan(shown.systems.findIndex(system => system.name === "RenderingSystemGroup"));
    });

    test("systems --unordered plays the project, lists systems without a stated order and says what it can't see", async () => {
        expect(await inspectCommand(["systems", "--unordered", "--project", DEMO_2D, "--no-generate", "--json"])).toBe(EXIT_SUCCESS);
        const shown = printed.json() as UnorderedSystemsReport;
        expect(shown.unordered).toEqual([]);
        expect(shown.notSeenRunning.includes("PanCameraSystem")).toBe(true);
        expect(shown.notSeenRunning.includes("LocalToWorldSystem")).toBe(false);
        expect(shown.notChecked.some(text => text.includes("getComponent"))).toBe(true);
    });
});

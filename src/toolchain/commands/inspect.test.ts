import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {dirname, join} from "path";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {DATA_ASSET_FORMAT, DATA_ASSET_VERSION, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../../engine/scene";
import {CliError, EXIT_SUCCESS, EXIT_USAGE} from "../cliArguments";
import {REPO_ROOT} from "../repoPaths";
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
const LINE_END = "\n";

let root = "";
let written: string[] = [];
const originalWrite = process.stdout.write;

function writeProjectFile(path: string, value: object): void {
    const target = join(root, path);
    mkdirSync(dirname(target), {recursive: true});
    writeFileSync(target, JSON.stringify(value));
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

function printedLines(): string[] {
    return written.join("").split(LINE_END).filter(line => line.length > 0);
}

function printedJson(): unknown {
    return JSON.parse(written.join(""));
}

async function failureOf(args: readonly string[]): Promise<CliError> {
    try {
        await inspectCommand(args);
    } catch (error) {
        if (error instanceof CliError) return error;
        throw error;
    }
    throw new Error("expected jsengine inspect to fail");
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
        written = [];
        process.stdout.write = ((chunk: string | Uint8Array) => {
            written.push(String(chunk));
            return true;
        }) as typeof process.stdout.write;
    });

    afterEach(() => {
        process.stdout.write = originalWrite;
        rmSync(root, {recursive: true, force: true});
    });

    test("scene prints the entity tree in sibling order, without Parent, then the scene's resources", async () => {
        expect(await inspectCommand(fixtureArgs("scene", SCENE_PATH))).toBe(EXIT_SUCCESS);
        expect(printedLines()).toEqual([
            "1 world: LocalPosition",
            "  3 enemy",
            "  2 player: Health",
            "4 player [disabled]",
            "resources: PhysicsSettings",
        ]);
    });

    test("prefab prints the same tree as JSON, finding its project from the file", async () => {
        expect(await inspectCommand(["prefab", "--json", join(root, PREFAB_PATH)])).toBe(EXIT_SUCCESS);
        const printed = printedJson() as {path: string, entities: {id: number, components: string[], children: {id: number}[]}[], resources: string[]};
        expect(printed.path).toBe(PREFAB_PATH);
        expect(printed.entities.map(entity => entity.id)).toEqual([WORLD_ID, STRAY_PLAYER_ID]);
        expect(printed.entities[0].children.map(child => child.id)).toEqual([ENEMY_ID, PLAYER_ID]);
        expect(printed.resources).toEqual(["PhysicsSettings"]);
    });

    test("a file given relative to --project resolves inside it", async () => {
        expect(await inspectCommand(["scene", SCENE_PATH, "--project", root])).toBe(EXIT_SUCCESS);
        expect(printedLines()[0]).toBe("1 world: LocalPosition");
    });

    test("an entity name shared by two entities asks for an id", async () => {
        const failure = await failureOf(fixtureArgs("scene", SCENE_PATH, "player"));
        expect(failure.exitCode).toBe(EXIT_USAGE);
        expect(failure.message.includes(`has 2 entities named "player" (ids ${PLAYER_ID}, ${STRAY_PLAYER_ID})`)).toBe(true);
    });

    test("an unknown entity names close matches", async () => {
        const failure = await failureOf(fixtureArgs("scene", SCENE_PATH, "enemmy"));
        expect(failure.message.includes(`has no entity named or numbered "enemmy"; did you mean enemy?`)).toBe(true);
    });

    test("a missing file names the close document paths", async () => {
        const failure = await failureOf(["scene", join(root, "scenes", "mian.scene.json")]);
        expect(failure.exitCode).toBe(EXIT_USAGE);
        expect(failure.message.includes("does not exist; did you mean")).toBe(true);
        expect(failure.message.includes("main.scene.json")).toBe(true);
    });

    test("a file of the wrong kind is refused", async () => {
        const failure = await failureOf(fixtureArgs("asset", SCENE_PATH));
        expect(failure.message.includes("is not a .asset.json file")).toBe(true);
    });

    test("--all applies only with an entity", async () => {
        const failure = await failureOf(fixtureArgs("scene", SCENE_PATH, "--all"));
        expect(failure.message).toBe("--all applies to inspect scene <file> <entity> only; drop it");
    });

    test("asset prints the type and every field", async () => {
        expect(await inspectCommand(fixtureArgs("asset", ASSET_PATH))).toBe(EXIT_SUCCESS);
        expect(printedLines()).toEqual([
            "Tuning",
            "  waves",
            `    firstWave: ${FIRST_WAVE}`,
            `    enemies: [{"name":"grunt","count":${GRUNT_COUNT}},{"name":"boss","count":1}]`,
        ]);
    });

    test("asset prints one field path, list items by index", async () => {
        expect(await inspectCommand(fixtureArgs("asset", ASSET_PATH, "waves.enemies.0"))).toBe(EXIT_SUCCESS);
        expect(printedLines()).toEqual([`waves.enemies.0: {"name":"grunt","count":${GRUNT_COUNT}}`]);
    });

    test("asset --json prints the value at the path", async () => {
        expect(await inspectCommand(fixtureArgs("asset", ASSET_PATH, "waves.firstWave", "--json"))).toBe(EXIT_SUCCESS);
        expect(printedJson()).toEqual({path: ASSET_PATH, type: "Tuning", field: "waves.firstWave", value: FIRST_WAVE});
    });

    test("an unknown field names close matches and a list index past the end names the length", async () => {
        expect((await failureOf(fixtureArgs("asset", ASSET_PATH, "waves.enemis"))).message).toBe(`${ASSET_PATH} waves has no field "enemis"; did you mean enemies?`);
        expect((await failureOf(fixtureArgs("asset", ASSET_PATH, "waves.enemies.5"))).message).toBe(`${ASSET_PATH} waves.enemies has 2 item(s); 5 is past the end`);
        expect((await failureOf(fixtureArgs("asset", ASSET_PATH, "waves..count"))).exitCode).toBe(EXIT_USAGE);
    });

    test("project summarises the manifest and lists the project's documents", async () => {
        expect(await inspectCommand(["project", "--project", root])).toBe(EXIT_SUCCESS);
        expect(printedLines()).toEqual([
            "name: Fixture",
            `startScene: ${SCENE_PATH}`,
            "resources",
            `  Tuning ${ASSET_PATH}`,
            "targets",
            "  terminal backend=cells",
            `  server port=${SERVER_PORT}`,
            "systems include: SpinSystem",
            "scenes",
            `  ${SCENE_PATH}`,
            "prefabs",
            `  ${PREFAB_PATH}`,
            "assets",
            `  ${ASSET_PATH}`,
        ]);
    });

    test("subjects and their arguments are checked", async () => {
        expect((await failureOf([])).message.includes("needs what to inspect first")).toBe(true);
        expect((await failureOf(["scenes"])).message.includes(`unknown inspect subject "scenes"`)).toBe(true);
        expect((await failureOf(["project", "extra", "--project", root])).message).toBe(`jsengine inspect project takes no names; drop "extra"`);
        expect((await failureOf(["project", "--backend", "cells", "--project", root])).message).toBe("--backend applies to inspect systems only; drop it");
    });

    test("an entity's fields show only what differs from the schema defaults, unless --all", async () => {
        expect(await inspectCommand(["scene", DEMO_2D_SCENE, "cross2", "--no-generate"])).toBe(EXIT_SUCCESS);
        const changed = printedLines();
        expect(changed[0]).toBe(`${CROSS2_ID} cross2`);
        expect(changed.includes(`    xyz: ${JSON.stringify(CROSS2_XYZ)}`)).toBe(true);
        expect(changed.includes(`    entity: ${CROSS2_PARENT_ID}`)).toBe(true);
        expect(changed.includes("  RandomizeTint")).toBe(true);
        expect(changed.some(line => line.includes("opacity"))).toBe(false);
        written = [];
        expect(await inspectCommand(["scene", DEMO_2D_SCENE, String(CROSS2_ID), "--all", "--no-generate"])).toBe(EXIT_SUCCESS);
        expect(printedLines().some(line => line.includes("opacity"))).toBe(true);
    });

    test("schemas lists every type in one line each and describes named ones with kinds and defaults", async () => {
        expect(await inspectCommand(["schemas", "--project", DEMO_2D, "--no-generate"])).toBe(EXIT_SUCCESS);
        const summary = printedLines();
        expect(summary.includes("component PanCamera [Camera]: stepXUnits, stepYUnits")).toBe(true);
        expect(summary.some(line => line.startsWith("resource Demo2dConfig: randomSeed, pixelPrefab"))).toBe(true);
        written = [];
        expect(await inspectCommand(["schemas", "PanCamera", "Demo2dConfig", "--project", DEMO_2D, "--no-generate"])).toBe(EXIT_SUCCESS);
        const detail = printedLines();
        expect(detail.slice(0, 3)).toEqual(["component PanCamera [Camera]", "  stepXUnits: number = 1", "  stepYUnits: number = 1"]);
        expect(detail.includes("  randomSeed: integer? = null")).toBe(true);
        expect(detail.includes("  pixelPrefab: asset<prefab> = null")).toBe(true);
    });

    test("an unknown schema names close matches", async () => {
        const failure = await failureOf(["schemas", "PanCamra", "--project", DEMO_2D, "--no-generate"]);
        expect(failure.message.includes(`no component, resource or named type "PanCamra"; did you mean PanCamera?`)).toBe(true);
    });

    test("systems starts the project headless and prints its update order", async () => {
        expect(await inspectCommand(["systems", "--project", DEMO_2D, "--no-generate", "--json"])).toBe(EXIT_SUCCESS);
        const printed = printedJson() as {backend: string, systems: {name: string, systems?: {name: string}[]}[]};
        expect(printed.backend).toBe("cells");
        const beforeTranslation = printed.systems.find(system => system.name === "BeforeTranslationSystemGroup");
        expect(beforeTranslation?.systems?.some(system => system.name === "PanCameraSystem")).toBe(true);
        expect(printed.systems.findIndex(system => system.name === "BeforeTranslationSystemGroup"))
            .toBeLessThan(printed.systems.findIndex(system => system.name === "RenderingSystemGroup"));
    });
});

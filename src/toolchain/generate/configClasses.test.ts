import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "fs";
import {dirname, join, resolve} from "path";
import * as ts from "typescript";
import {describe, expect, test} from "../../engine/testing/harness";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {DATA_ASSET_FORMAT, DATA_ASSET_VERSION} from "../../engine/scene/dataAssetDocument";
import {GENERATED_CONFIG_FILE, GENERATED_SCHEMAS_FILE} from "../projectLayout";
import {CONFIG_GENERATED_HEADER, CONFIG_GENERATOR} from "./configClasses";
import {UNREADABLE_CONFIG_ASSET_WARNING} from "./configAssets";
import {checkGeneratedFiles, writeGeneratedFiles} from "./generatedFiles";
import type {GeneratedFiles} from "./generatedFiles";
import type {GeneratorOutput} from "./generatedHeader";
import {projectCompilerOptions, ProjectSources, toPosix} from "./projectSources";

const REPO_ROOT = resolve(__dirname, "..", "..", "..");
const FIXTURE_PREFIX = join(__dirname, "fixture-config-");
const LINE_BREAK = "\r\n";
const CONFIG_PATH = "assets/config.asset.json";
const OTHER_PATH = "assets/other.asset.json";
const GENERATOR_TEST_TIMEOUT_MS = 30_000;

type FixtureFiles = Readonly<Record<string, string>>;
type JsonObject = Readonly<Record<string, unknown>>;

function manifest(resources: readonly {type: string, path: string}[]): string {
    return JSON.stringify({name: "Config fixture", resources});
}

function asset(type: string, schema: JsonObject | undefined, fields: JsonObject, types?: JsonObject): string {
    return JSON.stringify({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type, ...(types === undefined ? {} : {types}), ...(schema === undefined ? {} : {schema}), fields});
}

function configProject(schema: JsonObject | undefined, fields: JsonObject, types?: JsonObject): FixtureFiles {
    return {[PROJECT_MANIFEST_FILE]: manifest([{type: "GameConfig", path: CONFIG_PATH}]), [CONFIG_PATH]: asset("GameConfig", schema, fields, types)};
}

function withFixture<T>(files: FixtureFiles, body: (folder: string) => T): T {
    const folder = mkdtempSync(FIXTURE_PREFIX);
    try {
        for (const [path, text] of Object.entries(files)) {
            mkdirSync(dirname(join(folder, path)), {recursive: true});
            writeFileSync(join(folder, path), text);
        }
        return body(folder);
    } finally {
        rmSync(folder, {recursive: true, force: true});
    }
}

function generateFixture(files: FixtureFiles): GeneratorOutput {
    return withFixture(files, folder => CONFIG_GENERATOR.generate(ProjectSources.read(folder, REPO_ROOT)));
}

function configLines(files: FixtureFiles): string[] {
    const output = generateFixture(files);
    expect(output.sources.map(source => source.file)).toEqual([GENERATED_CONFIG_FILE]);
    return output.sources[0].source.split(LINE_BREAK);
}

function failureOf(files: FixtureFiles): string {
    try {
        generateFixture(files);
    } catch (error) {
        return error instanceof Error ? error.message : String(error);
    }
    return "no error";
}

function sourceOf(generated: GeneratedFiles, file: string): string {
    return generated.files.find(each => toPosix(each.path).endsWith(`/${file}`))?.source ?? "";
}

function diagnosticsOf(folder: string): string[] {
    const file = join(folder, GENERATED_CONFIG_FILE);
    const program = ts.createProgram({rootNames: [file], options: projectCompilerOptions()});
    return ts.getPreEmitDiagnostics(program, program.getSourceFile(file)).map(diagnostic => ts.flattenDiagnosticMessageText(diagnostic.messageText, LINE_BREAK));
}

const EVERY_KIND_TYPES = {Curve: {base: "number", max: "number?"}, Phase: "enum<Title=title|Playing=playing>"};
const EVERY_KIND_SCHEMA = {
    seed: "integer?", speed: "number", limit: "number", lives: "integer", visible: "boolean", title: "string", note: "string?",
    lines: "textLines", offset: "vec2", spawn: "vec3", facing: "rotation", tint: "rgb", ink: "textColor", glow: "textColor", shade: "textColor",
    phase: "Phase", mode: "enum<easy|hard>", prefab: "asset<prefab>?", mesh: "asset<mesh>",
    curve: "Curve", spare: "Curve?", hud: {label: "string", size: "integer"}, tints: ["rgb"], waves: [{count: "integer", curve: "Curve"}], grid: [["integer?"]],
};
const EVERY_KIND_FIELDS = {
    seed: null, speed: 1.5, limit: "Infinity", lives: 3, visible: true, title: "Swarm \"X\"", note: null,
    lines: ["a", "b"], offset: [1, 2], spawn: [0, -1, 2.5], facing: [0, 0, 0, 1], tint: "#FF8000", ink: "default", glow: {palette: 4}, shade: "#102030",
    phase: "Playing", mode: "hard", prefab: {path: "prefabs/ship.prefab.json"}, mesh: null,
    curve: {base: 1, max: null}, spare: null, hud: {label: "HUD", size: 2}, tints: ["#000001"], waves: [{count: 4, curve: {base: 2, max: 9}}], grid: [[1, null], []],
};

describe("config generator", () => {
    test("emits enums, struct classes with kind defaults and the resource class initialised from the asset fields", () => {
        expect(configLines(configProject(EVERY_KIND_SCHEMA, EVERY_KIND_FIELDS, EVERY_KIND_TYPES))).toEqual([
            CONFIG_GENERATED_HEADER,
            'import {Resource} from "@jsengine/engine/core";',
            'import {Vec2, Vec3, Vec4} from "@jsengine/engine/math";',
            'import {TextColor} from "@jsengine/engine/rendering";',
            'import type {Mesh} from "@jsengine/engine/rendering/3d";',
            'import type {Int, PrefabAsset, Quat, Rgb, TextLines} from "@jsengine/engine/scene";',
            "",
            "export const Phase = {",
            '    Title: "title",',
            '    Playing: "playing",',
            "} as const;",
            "",
            "export type Phase = typeof Phase[keyof typeof Phase];",
            "",
            "export const GameConfigMode = {",
            '    easy: "easy",',
            '    hard: "hard",',
            "} as const;",
            "",
            "export type GameConfigMode = typeof GameConfigMode[keyof typeof GameConfigMode];",
            "",
            "export class Curve {",
            "    public base: number = 0;",
            "    public max: number | undefined = undefined;",
            "}",
            "",
            "export class GameConfigHud {",
            "    public label: string = \"\";",
            "    public size: Int = 0;",
            "}",
            "",
            "export class GameConfigWaves {",
            "    public count: Int = 0;",
            "    public curve: Curve = new Curve();",
            "}",
            "",
            "export class GameConfig extends Resource {",
            "    public seed: Int | undefined = undefined;",
            "    public speed: number = 1.5;",
            "    public limit: number = Number.POSITIVE_INFINITY;",
            "    public lives: Int = 3;",
            "    public visible: boolean = true;",
            "    public title: string = \"Swarm \\\"X\\\"\";",
            "    public note: string | undefined = undefined;",
            "    public lines: TextLines = [\"a\", \"b\"];",
            "    public offset: Vec2 = Vec2.alloc(1, 2);",
            "    public spawn: Vec3 = Vec3.alloc(0, -1, 2.5);",
            "    public facing: Quat = Vec4.alloc(0, 0, 0, 1);",
            "    public tint: Rgb = 0xff8000;",
            "    public ink: TextColor = TextColor.DEFAULT;",
            "    public glow: TextColor = TextColor.palette(4);",
            "    public shade: TextColor = TextColor.packedRgb(0x102030);",
            "    public phase: Phase = Phase.Playing;",
            "    public mode: GameConfigMode = GameConfigMode.hard;",
            "    public prefab: PrefabAsset | undefined = undefined;",
            "    public mesh: Mesh | undefined = undefined;",
            "    public curve: Curve = Object.assign(new Curve(), {",
            "        base: 1,",
            "        max: undefined,",
            "    });",
            "    public spare: Curve | undefined = undefined;",
            "    public hud: GameConfigHud = Object.assign(new GameConfigHud(), {",
            "        label: \"HUD\",",
            "        size: 2,",
            "    });",
            "    public tints: Rgb[] = [0x000001];",
            "    public waves: GameConfigWaves[] = [",
            "        Object.assign(new GameConfigWaves(), {",
            "            count: 4,",
            "            curve: Object.assign(new Curve(), {",
            "                base: 2,",
            "                max: 9,",
            "            }),",
            "        }),",
            "    ];",
            "    public grid: (Int | undefined)[][] = [",
            "        [1, undefined],",
            "        [],",
            "    ];",
            "}",
            "",
        ]);
    });

    test("the generated module typechecks against the engine entry points", () => {
        withFixture(configProject(EVERY_KIND_SCHEMA, EVERY_KIND_FIELDS, EVERY_KIND_TYPES), folder => {
            writeGeneratedFiles(folder);
            expect(diagnosticsOf(folder)).toEqual([]);
        });
    }, GENERATOR_TEST_TIMEOUT_MS);

    test("an asset may name another config asset's type, and a project without typed assets gets no file", () => {
        const files = {
            [PROJECT_MANIFEST_FILE]: manifest([{type: "GameConfig", path: CONFIG_PATH}, {type: "Waves", path: OTHER_PATH}, {type: "Plain", path: "assets/plain.asset.json"}]),
            [CONFIG_PATH]: asset("GameConfig", {waves: "asset<Waves>?"}, {waves: {path: OTHER_PATH}}),
            [OTHER_PATH]: asset("Waves", {count: "integer"}, {count: 2}),
            "assets/plain.asset.json": asset("Plain", undefined, {count: 1}),
        };
        const lines = configLines(files);
        expect(lines.includes("    public waves: Waves | undefined = undefined;")).toBe(true);
        expect(lines.includes("export class Waves extends Resource {")).toBe(true);
        expect(lines.some(line => line.includes("Plain"))).toBe(false);
        expect(generateFixture(configProject(undefined, {count: 1})).sources).toEqual([]);
    });

    test("an unreadable bound asset is a warning; a bad schema, a mismatched binding, a clashing name or a bad value is an error", () => {
        const unreadable = generateFixture({[PROJECT_MANIFEST_FILE]: manifest([{type: "GameConfig", path: CONFIG_PATH}]), [CONFIG_PATH]: "{"});
        expect(unreadable.sources).toEqual([]);
        expect(unreadable.warnings.length).toBe(1);
        expect(unreadable.warnings[0].startsWith(`${CONFIG_PATH} ${UNREADABLE_CONFIG_ASSET_WARNING}: `)).toBe(true);
        expect(failureOf(configProject({speed: "flaot"}, {speed: 1}))).toBe(`Data asset "${CONFIG_PATH}": schema.speed: "flaot" is not a field kind and names no entry in types`);
        expect(failureOf({...configProject({speed: "number"}, {speed: 1}), [CONFIG_PATH]: asset("Other", {speed: "number"}, {speed: 1})}))
            .toBe(`${CONFIG_PATH} holds a Other, but the project manifest binds it as GameConfig`);
        expect(failureOf(configProject({spawn: "Vec3"}, {spawn: {x: 1}}, {Vec3: {x: "number"}}))).toBe(`${CONFIG_PATH} declares the config type Vec3, which the engine already declares`);
        expect(failureOf(configProject({hud: {size: "integer"}}, {hud: {size: 1}}, {GameConfigHud: {size: "integer"}})))
            .toBe(`${CONFIG_PATH} declares the config type GameConfigHud, which ${CONFIG_PATH} already declares`);
        expect(failureOf(configProject({lives: "integer"}, {lives: 1.5}))).toBe(`${CONFIG_PATH}: fields.lives must be a whole number, got 1.5`);
        expect(failureOf(configProject({phase: "enum<a|b>"}, {phase: "c"}))).toBe(`${CONFIG_PATH}: fields.phase must be one of a, b, got "c"`);
    });

    test("the same asset generates byte-identical output", () => {
        const files = configProject(EVERY_KIND_SCHEMA, EVERY_KIND_FIELDS, EVERY_KIND_TYPES);
        expect(configLines(files)).toEqual(configLines(files));
    });
});

describe("config classes in the schema list", () => {
    const SCRIPT = `import {GameConfig} from "../generated/config";\nexport const configType = GameConfig;\n`;

    test("the schema list derives the config resource's entry from the generated classes, in the same run", () => {
        const files = {...configProject({speed: "number", hud: {size: "integer"}}, {speed: 2, hud: {size: 1}}), "scripts/uses.ts": SCRIPT};
        withFixture(files, folder => {
            const generated = checkGeneratedFiles(folder);
            const schemas = sourceOf(generated, GENERATED_SCHEMAS_FILE);
            expect(schemas.includes('import {GameConfig, GameConfigHud} from "./config";')).toBe(true);
            expect(schemas.includes('{kind: "resource", ctor: GameConfig, name: "GameConfig", fields: [')).toBe(true);
            expect(schemas.includes('{key: "hud", kind: "struct", typeName: "GameConfigHud", create: () => new GameConfigHud(), fields: [')).toBe(true);
            expect(sourceOf(generated, GENERATED_CONFIG_FILE).startsWith(CONFIG_GENERATED_HEADER)).toBe(true);
        });
    }, GENERATOR_TEST_TIMEOUT_MS);

    test("a type defined by both a config asset and a hand-written class is an error", () => {
        const handWritten = `import {Resource} from "@jsengine/engine/core";\nexport class GameConfig extends Resource {\n    public speed = 0;\n}\n`;
        const files = {...configProject({speed: "number"}, {speed: 2}), "scripts/gameConfig.ts": handWritten};
        withFixture(files, folder => {
            expect(() => checkGeneratedFiles(folder)).toThrow(`GameConfig is defined by both ${GENERATED_CONFIG_FILE} (from a config asset's schema) and scripts/gameConfig.ts; delete the hand-written class`);
        });
    }, GENERATOR_TEST_TIMEOUT_MS);
});

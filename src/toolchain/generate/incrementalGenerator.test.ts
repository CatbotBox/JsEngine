import {relative} from "path";
import {describe, expect, test} from "../../engine/testing/harness";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {DATA_ASSET_FORMAT, DATA_ASSET_VERSION} from "../../engine/scene/dataAssetDocument";
import {sceneText} from "../../engine/testing/sceneDocuments";
import {GENERATED_RESOURCES_FILE, GENERATED_SCHEMAS_FILE, GENERATED_SYSTEMS_FILE} from "../projectLayout";
import {ENGINE_KEEPING_PROGRAM_HOST, ProjectFixture} from "../testing/projectFixture";
import {checkGeneratedFiles} from "./generatedFiles";
import type {GeneratedFiles} from "./generatedFiles";
import {IncrementalGenerator} from "./incrementalGenerator";
import {toPosix} from "./projectSources";

const GENERATOR_TEST_TIMEOUT_MS = 30_000;
const SPEED_FILE = "speed.ts";
const COMPONENTS_FILE = "components.ts";
const SPIN_SYSTEM_FILE = "spinSystem.ts";
const SHAPES_FILE = "shapes.ts";
const SHAPE_FOLDER_FILE = "shape/index.ts";
const SHAPE_DECLARATION_FILE = "shape.d.ts";
const GAME_FILE = "game.ts";
const ENGINE_MODULES_FILE = "engineModules.ts";
const WOBBLE_SYSTEM_FILE = "wobbleSystem.ts";
const SCENE_FILE = "scenes/main.scene.json";
const TUNING_FILE = "assets/tuning.asset.json";
const MANIFEST = {name: "Incremental"};
const RENDER_MESH_ENTRY = "RENDER_MESH_SCHEMA_ENTRY";
const SPRITE_ENTRY = "SPRITE_SCHEMA_ENTRY";
const CAMERA_ENTRY = "CAMERA_SCHEMA_ENTRY";
const SPEED_AS_NUMBER = `export type Speed = number;\n`;
const SPEED_AS_INT = `import type {Int} from "@jsengine/engine/scene";\nexport type Speed = Int;\n`;
const SHAPES_FROM_ENGINE = `import * as Rendering3d from "@jsengine/engine/rendering/3d";\nexport const shapes = Rendering3d;\n`;
const SHAPES_OF_OUR_OWN = `export const shapes = {RenderMesh: 0};\n`;
const SHAPE_DECLARATION = `import * as Rendering2d from "@jsengine/engine/rendering/2d";\nexport declare const shape: typeof Rendering2d;\n`;
const WOBBLE_SYSTEM = `import {System} from "@jsengine/engine/core";\nexport class WobbleSystem extends System {\n    public onUpdate(): void {\n    }\n}\n`;

const FIXTURE: Readonly<Record<string, string>> = {
    [SPEED_FILE]: SPEED_AS_NUMBER,
    [COMPONENTS_FILE]: `import {Component} from "@jsengine/engine/core";\nimport type {Speed} from "./speed";\nexport class Mover extends Component {\n    public speed: Speed = 0 as Speed;\n}\n`,
    [SPIN_SYSTEM_FILE]: `import {System} from "@jsengine/engine/core";\nimport {Mover} from "./components";\nexport class SpinSystem extends System {\n    public readonly target = Mover;\n    public onUpdate(): void {\n    }\n}\n`,
    [SHAPES_FILE]: SHAPES_FROM_ENGINE,
    [SHAPE_FOLDER_FILE]: `export const shape = {Sprite: 0};\n`,
    [GAME_FILE]: `import {shape} from "./shape";\nimport {shapes} from "./shapes";\nexport const HELD_MESH = shapes.RenderMesh;\nexport const HELD_SPRITE = shape.Sprite;\n`,
    [ENGINE_MODULES_FILE]: `import * as Rendering2d from "@jsengine/engine/rendering/2d";\nimport * as Scene from "@jsengine/engine/scene";\nexport const ENGINE_MODULES = [Rendering2d, Scene];\n`,
};

const generator = new IncrementalGenerator();

class IncrementalFixture extends ProjectFixture {
    public constructor() {
        super(FIXTURE, MANIFEST);
    }

    public regenerate(): GeneratedFiles {
        const [generated] = generator.writeGeneratedFiles([this.folder]);
        const full = checkGeneratedFiles(this.folder, ENGINE_KEEPING_PROGRAM_HOST);
        expect(full.files.filter(file => file.state !== "upToDate").map(file => file.path)).toEqual([]);
        expect(generated.files.map(file => [file.path, file.source])).toEqual(full.files.map(file => [file.path, file.source]));
        expect(generated.warnings).toEqual(full.warnings);
        return generated;
    }

    public extractedFiles(): string[] {
        return generator.lastRound.extractedFiles.map(file => toPosix(relative(this.folder, file))).sort();
    }

    public get parsedFiles(): number {
        return generator.lastRound.parsedFiles;
    }

    public get reusedPrograms(): number {
        return generator.lastRound.reusedPrograms;
    }
}

function withFixture(body: (fixture: IncrementalFixture) => void): void {
    const fixture = new IncrementalFixture();
    try {
        body(fixture);
    } finally {
        fixture.dispose();
    }
}

function sourceOf(generated: GeneratedFiles, file: string): string {
    const found = generated.files.find(each => toPosix(each.path).endsWith(`/${file}`));
    if (found === undefined) throw new Error(`no ${file} was generated`);
    return found.source;
}

function tuningAsset(schema: Readonly<Record<string, string>>, fields: Readonly<Record<string, number>>): string {
    return JSON.stringify({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: "Tuning", schema, fields});
}

describe("incremental generation", () => {
    test("an edit regenerates what a full run generates, re-extracting only the edited file and the files that import it", () => {
        withFixture(fixture => {
            const first = fixture.regenerate();
            expect(fixture.reusedPrograms).toBe(0);
            expect(fixture.extractedFiles()).toEqual([COMPONENTS_FILE, ENGINE_MODULES_FILE, GAME_FILE, SHAPE_FOLDER_FILE, SHAPES_FILE, SPEED_FILE, SPIN_SYSTEM_FILE].sort());
            expect(sourceOf(first, GENERATED_SCHEMAS_FILE).includes(RENDER_MESH_ENTRY)).toBe(true);

            const unchanged = fixture.regenerate();
            expect([fixture.parsedFiles, fixture.reusedPrograms, fixture.extractedFiles().length]).toEqual([0, 1, 0]);
            expect(unchanged.files.map(file => file.source)).toEqual(first.files.map(file => file.source));

            fixture.write(SPEED_FILE, SPEED_AS_INT);
            const retyped = fixture.regenerate();
            expect([fixture.parsedFiles, fixture.reusedPrograms]).toEqual([1, 1]);
            expect(fixture.extractedFiles()).toEqual([COMPONENTS_FILE, SPEED_FILE, SPIN_SYSTEM_FILE].sort());
            expect(sourceOf(retyped, GENERATED_SCHEMAS_FILE).includes(`{key: "speed", kind: "integer", typeName: "Speed"}`)).toBe(true);

            fixture.write(SHAPES_FILE, SHAPES_OF_OUR_OWN);
            const reshaped = fixture.regenerate();
            expect(fixture.extractedFiles()).toEqual([GAME_FILE, SHAPES_FILE]);
            expect(sourceOf(reshaped, GENERATED_SCHEMAS_FILE).includes(RENDER_MESH_ENTRY)).toBe(false);
        });
    }, GENERATOR_TEST_TIMEOUT_MS);

    test("a new file that changes where an unchanged file's import resolves re-resolves the program", () => {
        withFixture(fixture => {
            expect(sourceOf(fixture.regenerate(), GENERATED_SCHEMAS_FILE).includes(SPRITE_ENTRY)).toBe(false);
            fixture.write(SHAPE_DECLARATION_FILE, SHAPE_DECLARATION);
            const shadowed = fixture.regenerate();
            expect([fixture.parsedFiles, fixture.reusedPrograms]).toEqual([1, 0]);
            expect(fixture.extractedFiles()).toEqual([GAME_FILE]);
            expect(sourceOf(shadowed, GENERATED_SCHEMAS_FILE).includes(SPRITE_ENTRY)).toBe(true);
            fixture.remove(SHAPE_DECLARATION_FILE);
            expect(sourceOf(fixture.regenerate(), GENERATED_SCHEMAS_FILE).includes(SPRITE_ENTRY)).toBe(false);
        });
    }, GENERATOR_TEST_TIMEOUT_MS);

    test("added and removed files, data files and the manifest regenerate as a full run does", () => {
        withFixture(fixture => {
            fixture.regenerate();
            fixture.write(WOBBLE_SYSTEM_FILE, WOBBLE_SYSTEM);
            fixture.write(SCENE_FILE, sceneText({name: "thing", components: {Camera: {}}}));
            const added = fixture.regenerate();
            expect(fixture.extractedFiles()).toEqual([WOBBLE_SYSTEM_FILE]);
            expect(sourceOf(added, GENERATED_SYSTEMS_FILE).includes("WobbleSystem")).toBe(true);
            expect(sourceOf(added, GENERATED_SCHEMAS_FILE).includes(CAMERA_ENTRY)).toBe(true);

            fixture.write(PROJECT_MANIFEST_FILE, JSON.stringify({...MANIFEST, systems: {exclude: ["SpinSystem", "Missing"]}}));
            const excluded = fixture.regenerate();
            expect([fixture.parsedFiles, fixture.extractedFiles().length]).toEqual([0, 0]);
            expect(sourceOf(excluded, GENERATED_SYSTEMS_FILE).includes("SpinSystem")).toBe(false);
            expect(excluded.warnings.length).toBe(1);

            fixture.remove(WOBBLE_SYSTEM_FILE);
            fixture.remove(SCENE_FILE);
            const removed = fixture.regenerate();
            expect(sourceOf(removed, GENERATED_SYSTEMS_FILE).includes("WobbleSystem")).toBe(false);
            expect(sourceOf(removed, GENERATED_SCHEMAS_FILE).includes(CAMERA_ENTRY)).toBe(false);
        });
    }, GENERATOR_TEST_TIMEOUT_MS);

    test("editing a resource file's schema regenerates its classes and their schema entries, and a value-only edit changes nothing", () => {
        withFixture(fixture => {
            fixture.write(PROJECT_MANIFEST_FILE, JSON.stringify({...MANIFEST, resources: [{type: "Tuning", path: TUNING_FILE}]}));
            fixture.write(TUNING_FILE, tuningAsset({speed: "number"}, {speed: 1}));
            const first = fixture.regenerate();
            expect(sourceOf(first, GENERATED_RESOURCES_FILE).includes("    public speed: number = 0;")).toBe(true);
            expect(sourceOf(first, GENERATED_SCHEMAS_FILE).includes(`{kind: "resource", ctor: Tuning, name: "Tuning", fields: [`)).toBe(true);
            fixture.write(TUNING_FILE, tuningAsset({speed: "number", lives: "integer"}, {speed: 1, lives: 2}));
            const retyped = fixture.regenerate();
            expect(sourceOf(retyped, GENERATED_RESOURCES_FILE).includes("    public lives: Int = 0;")).toBe(true);
            expect(sourceOf(retyped, GENERATED_SCHEMAS_FILE).includes(`{key: "lives", kind: "integer"},`)).toBe(true);
            fixture.write(TUNING_FILE, tuningAsset({speed: "number", lives: "integer"}, {speed: 2, lives: 3}));
            const revalued = fixture.regenerate();
            expect(revalued.files.filter(file => file.state !== "upToDate")).toEqual([]);
            expect([fixture.parsedFiles, fixture.reusedPrograms, fixture.extractedFiles().length]).toEqual([0, 1, 0]);
        });
    }, GENERATOR_TEST_TIMEOUT_MS);
});

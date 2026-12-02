import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "fs";
import {dirname, join, resolve} from "path";
import {describe, expect, test} from "../../engine/testing/harness";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {GENERATED_INPUT_ACTIONS_FILE} from "../projectLayout";
import type {GeneratorOutput} from "./generatedHeader";
import {
    DUPLICATE_INPUT_ACTION_WARNING,
    INPUT_ACTIONS_GENERATED_HEADER,
    INPUT_ACTIONS_GENERATOR,
    MISSING_INPUT_MAP_WARNING,
    UNNAMED_INPUT_ACTION_WARNING,
    UNREADABLE_INPUT_MAP_WARNING,
} from "./inputActions";
import {ProjectSources} from "./projectSources";

const REPO_ROOT = resolve(__dirname, "..", "..", "..");
const FIXTURE_PREFIX = join(__dirname, "fixture-input-actions-");
const LINE_BREAK = "\r\n";
const INPUT_PATH = "assets/input.asset.json";
const ENTRY_PREFIX = "    ";
const EMPTY_TABLE = "export const projectInputActionNames = {} as const;";

type FixtureFiles = Readonly<Record<string, string>>;

function manifest(resources: readonly {type: string, path: string}[]): string {
    return JSON.stringify({name: "Input actions fixture", resources});
}

function inputAsset(actions: readonly unknown[]): string {
    return JSON.stringify({format: "jsengine-asset", version: 1, type: "InputMap", fields: {actions}});
}

const BOUND_INPUT: FixtureFiles = {[PROJECT_MANIFEST_FILE]: manifest([{type: "InputMap", path: INPUT_PATH}])};

function generateFixture(files: FixtureFiles): GeneratorOutput {
    const folder = mkdtempSync(FIXTURE_PREFIX);
    try {
        for (const [path, text] of Object.entries(files)) {
            mkdirSync(dirname(join(folder, path)), {recursive: true});
            writeFileSync(join(folder, path), text);
        }
        return INPUT_ACTIONS_GENERATOR.generate(ProjectSources.read(folder, REPO_ROOT));
    } finally {
        rmSync(folder, {recursive: true, force: true});
    }
}

function sourceOf(output: GeneratorOutput): string {
    expect(output.sources.map(source => source.file)).toEqual([GENERATED_INPUT_ACTIONS_FILE]);
    return output.sources[0].source;
}

function entriesOf(output: GeneratorOutput): string[] {
    return sourceOf(output).split(LINE_BREAK).filter(line => line.startsWith(ENTRY_PREFIX) && !line.includes("return ")).map(line => line.trim());
}

describe("input actions generator", () => {
    test("lists the InputMap asset's action names in asset order, typed and resolvable through projectInputActionsOf", () => {
        const output = generateFixture({...BOUND_INPUT, [INPUT_PATH]: inputAsset([{name: "moveUp", keys: ["W"]}, {name: "fire"}, {name: "aim"}])});
        const source = sourceOf(output);
        expect(source.startsWith(INPUT_ACTIONS_GENERATED_HEADER + LINE_BREAK)).toBe(true);
        expect(entriesOf(output)).toEqual(['moveUp: "moveUp",', 'fire: "fire",', 'aim: "aim",']);
        expect(source.includes("export type ProjectInputActions = ResolvedInputActions<typeof projectInputActionNames>;")).toBe(true);
        expect(source.includes("export function projectInputActionsOf(world: World): ProjectInputActions {")).toBe(true);
        expect(source.includes('import {resolveInputActions} from "@jsengine/engine/input";')).toBe(true);
        expect(output.warnings).toEqual([]);
    });

    test("quotes a name that is not an identifier, and warns about unnamed and repeated actions instead of failing", () => {
        const output = generateFixture({...BOUND_INPUT, [INPUT_PATH]: inputAsset([{name: "fire 1"}, {name: "fire 1"}, {keys: ["X"]}, {name: ""}])});
        expect(entriesOf(output)).toEqual(['"fire 1": "fire 1",']);
        expect(output.warnings).toEqual([
            `${INPUT_PATH} ${DUPLICATE_INPUT_ACTION_WARNING}: "fire 1"`,
            `${INPUT_PATH} ${UNNAMED_INPUT_ACTION_WARNING}`,
            `${INPUT_PATH} ${UNNAMED_INPUT_ACTION_WARNING}`,
        ]);
    });

    test("a project without an InputMap resource still gets the file, with an empty table and no warning", () => {
        const output = generateFixture({[PROJECT_MANIFEST_FILE]: manifest([])});
        expect(sourceOf(output).includes(EMPTY_TABLE)).toBe(true);
        expect(output.warnings).toEqual([]);
    });

    test("a missing or unreadable input asset gives an empty table and a warning", () => {
        const missing = generateFixture(BOUND_INPUT);
        expect(sourceOf(missing).includes(EMPTY_TABLE)).toBe(true);
        expect(missing.warnings).toEqual([`${INPUT_PATH} ${MISSING_INPUT_MAP_WARNING}`]);
        const unreadable = generateFixture({...BOUND_INPUT, [INPUT_PATH]: "{not json"});
        expect(sourceOf(unreadable).includes(EMPTY_TABLE)).toBe(true);
        expect(unreadable.warnings.length).toBe(1);
        expect(unreadable.warnings[0].startsWith(`${INPUT_PATH} ${UNREADABLE_INPUT_MAP_WARNING}: `)).toBe(true);
    });

    test("the same asset generates byte-identical output", () => {
        const files = {...BOUND_INPUT, [INPUT_PATH]: inputAsset([{name: "b"}, {name: "a"}])};
        expect(sourceOf(generateFixture(files))).toBe(sourceOf(generateFixture(files)));
    });
});

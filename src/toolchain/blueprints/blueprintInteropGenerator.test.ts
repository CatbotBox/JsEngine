import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {dirname, join} from "path";
import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import {BLUEPRINT_FILE_FORMAT, BLUEPRINT_FILE_VERSION} from "../../engine/blueprints/blueprintFile";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {CliError} from "../cliArguments";
import {linkEnginePackages} from "../enginePackageLinks";
import {checkGeneratedFiles, writeGeneratedFiles} from "../generate/generatedFiles";
import {ONE_SHOT_PROGRAM_HOST, ProjectSources} from "../generate/projectSources";
import {projectTypeDiagnostics} from "../generate/projectTypeDiagnostics";
import {GENERATED_BLUEPRINTS_FOLDER} from "../projectLayout";
import {REPO_ROOT} from "../repoPaths";
import type {BlueprintCatalogFunction} from "./blueprintCatalog";
import {readBlueprintGraph} from "./blueprintsGenerator";
import {projectBlueprintCatalog} from "./projectBlueprintCatalog";

type GraphNode = readonly [id: string, type: string, values?: Readonly<Record<string, unknown>>];
type GraphLink = readonly [from: string, to: string];

interface GraphFunction {
    readonly name: string;
    readonly exported: boolean;
    readonly inputs: readonly object[];
    readonly outputs: readonly object[];
    readonly nodes: readonly GraphNode[];
    readonly links: readonly GraphLink[];
}

const GENERATOR_TEST_TIMEOUT_MS = 60_000;
const FIXTURE_PREFIX = join(tmpdir(), "jsengine-blueprint-interop-");
const NODE_SPACING = 240;
const SCORING_SCRIPT = "scripts/scoring.ts";
const SCORING_SOURCE = [
    "import type {Entity, World} from \"@jsengine/engine/core\";",
    "import type {ReadonlyVec, Vec3} from \"@jsengine/engine/math\";",
    "",
    "export function scaled(points: number, factor?: number): number {",
    "    return points * (factor ?? 1);",
    "}",
    "",
    "export const aimAt = (world: World, from: Entity, target: ReadonlyVec<3>): Vec3 => world.resources as never;",
    "export function log(message: string, loud: boolean): void {}",
    "export function pair(value: number): [number, number] {",
    "    return [value, value];",
    "}",
    "export function many(...values: number[]): number {",
    "    return values.length;",
    "}",
    "export function same<T>(value: T): T {",
    "    return value;",
    "}",
    "export function move(target: Vec3): void {}",
    "export function overloaded(value: number): number;",
    "export function overloaded(value: string): string;",
    "export function overloaded(value: number | string): number | string {",
    "    return value;",
    "}",
    "export function named(result: number): number {",
    "    return result;",
    "}",
    "export let changing = (value: number): number => value;",
    "export const expression = function (value: number): number {",
    "    return value;",
    "};",
    "export default function main(): void {}",
    "function hidden(): void {}",
    "",
].join("\n");
const SCORING_TEST = "scripts/scoring.test.ts";
const SCORING_TEST_SOURCE = "export function tested(value: number): number {\n    return value;\n}\n";
const COACH_SCRIPT = "scripts/coach.ts";
const COACH_SOURCE = [
    "import type {Entity, World} from \"@jsengine/engine/core\";",
    "import {addPoints, Scorer} from \"../generated/blueprints/scorer\";",
    "",
    "export function coach(world: World, player: Entity): number {",
    "    Scorer.raiseScored(world, player, 1);",
    "    return addPoints(world, player, 2);",
    "}",
    "",
].join("\n");
const SCORER_BLUEPRINT = "blueprints/scorer.blueprint.json";
const REFEREE_BLUEPRINT = "blueprints/referee.blueprint.json";
const SCORER_MODULE = `${GENERATED_BLUEPRINTS_FOLDER}/scorer.ts`;
const REFEREE_MODULE = `${GENERATED_BLUEPRINTS_FOLDER}/referee.ts`;
const ADD_POINTS: GraphFunction = {
    name: "addPoints",
    exported: true,
    inputs: [{name: "points", type: "number"}],
    outputs: [{name: "total", type: "number"}],
    nodes: [["entry", "function.entry"], ["scale", "script.call", {function: "scripts/scoring#scaled", factor: 2}], ["store", "field.add", {field: "Scorer.total"}], ["total", "variable.get", {variable: "total"}], ["done", "function.return"]],
    links: [["entry.then", "scale.in"], ["entry.points", "scale.points"], ["scale.then", "store.in"], ["scale.result", "store.value"], ["store.then", "done.in"], ["total.value", "done.total"]],
};
const folders: string[] = [];

function write(folder: string, path: string, text: string): void {
    mkdirSync(dirname(join(folder, path)), {recursive: true});
    writeFileSync(join(folder, path), text);
}

function nodesOf(nodes: readonly GraphNode[]): object[] {
    return nodes.map(([id, type, values = {}], index) => ({id, type, at: [index * NODE_SPACING, 0], values}));
}

function blueprintText(name: string, nodes: readonly GraphNode[], links: readonly GraphLink[], functions: readonly GraphFunction[] = []): string {
    return JSON.stringify({
        format: BLUEPRINT_FILE_FORMAT,
        version: BLUEPRINT_FILE_VERSION,
        component: {name, category: "Scoring", requires: [], includeDisabled: false},
        variables: [{name: "total", type: "number", default: 0}],
        settings: {after: [], before: [], roles: "ClientAndServer", predicted: false},
        nodes: nodesOf(nodes),
        links,
        functions: functions.map(each => ({...each, nodes: nodesOf(each.nodes)})),
    });
}

function projectFolder(): string {
    const folder = mkdtempSync(FIXTURE_PREFIX);
    folders.push(folder);
    linkEnginePackages(folder);
    write(folder, PROJECT_MANIFEST_FILE, JSON.stringify({name: "Interop"}));
    write(folder, SCORING_SCRIPT, SCORING_SOURCE);
    return folder;
}

function signatureOf(callable: BlueprintCatalogFunction): string {
    const parameters = callable.parameters.map(parameter => `${parameter.name}${parameter.optional ? "?" : ""}: ${parameter.type}`);
    return `${callable.key}(${[...(callable.takesWorld ? ["world"] : []), ...parameters].join(", ")}): ${callable.result ?? "void"} from ${callable.source.module}`;
}

function generationDetails(folder: string): readonly string[] {
    try {
        checkGeneratedFiles(folder);
    } catch (error) {
        if (error instanceof CliError) return error.details;
        throw error;
    }
    return [];
}

afterEach(() => {
    for (const folder of folders.splice(0)) rmSync(folder, {recursive: true, force: true});
});

describe("blueprint interop with project code", () => {
    test("exported functions whose types map to pins become catalog functions; tests, defaults and other signatures do not", () => {
        const folder = projectFolder();
        write(folder, SCORING_TEST, SCORING_TEST_SOURCE);
        write(folder, SCORER_BLUEPRINT, blueprintText("Scorer", [], []));
        const sources = ProjectSources.read(folder, REPO_ROOT);
        const catalog = projectBlueprintCatalog(sources, readBlueprintGraph(folder, SCORER_BLUEPRINT, []));
        expect([...catalog.functions.values()].map(signatureOf)).toEqual([
            "scripts/scoring#scaled(points: number, factor?: number): number from ../../scripts/scoring",
            "scripts/scoring#log(message: string, loud: boolean): void from ../../scripts/scoring",
            "scripts/scoring#aimAt(world, from: entity, target: vec3): vec3 from ../../scripts/scoring",
        ]);
    }, GENERATOR_TEST_TIMEOUT_MS);

    test("graphs call project functions and raise other graphs' events, and hand-written code calls graph functions and raises their events", () => {
        const folder = projectFolder();
        write(folder, COACH_SCRIPT, COACH_SOURCE);
        write(folder, SCORER_BLUEPRINT, blueprintText("Scorer", [
            ["scored", "event.custom", {event: "scored", parameters: [{name: "points", type: "number"}]}],
            ["add", "function.call", {function: "addPoints"}],
        ], [["scored.then", "add.in"], ["scored.points", "add.points"]], [ADD_POINTS]));
        write(folder, REFEREE_BLUEPRINT, blueprintText("Referee", [
            ["tick", "event.tick"],
            ["self", "entity.self"],
            ["award", "event.raise", {event: "Scorer.scored", points: 3}],
            ["train", "script.call", {function: "scripts/coach#coach"}],
        ], [["tick.then", "award.in"], ["self.entity", "award.entity"], ["award.then", "train.in"], ["self.entity", "train.player"]]));
        const written = writeGeneratedFiles(folder, ONE_SHOT_PROGRAM_HOST, projectTypeDiagnostics);
        expect(written.typeDiagnostics).toEqual([]);
        const scorer = readFileSync(join(folder, SCORER_MODULE), "utf8"), referee = readFileSync(join(folder, REFEREE_MODULE), "utf8");
        expect(scorer.includes("import {scaled} from \"../../scripts/scoring\";")).toBe(true);
        expect(scorer.includes("export function addPoints(world: World, entity: Entity, points: number): number {")).toBe(true);
        expect(scorer.includes("public static raiseScored(world: World, entity: Entity, points: number): void {")).toBe(true);
        expect(referee.includes("import {Scorer} from \"./scorer\";")).toBe(true);
        expect(referee.includes("import {coach} from \"../../scripts/coach\";")).toBe(true);
        expect(referee.includes("CallQueue")).toBe(false);
        expect(checkGeneratedFiles(folder).files.filter(file => file.state !== "upToDate").map(file => file.path)).toEqual([]);
    }, GENERATOR_TEST_TIMEOUT_MS);

    test("a graph naming a project function that no longer maps to pins fails generation naming the node and a close match", () => {
        const folder = projectFolder();
        write(folder, SCORER_BLUEPRINT, blueprintText("Scorer", [["tick", "event.tick"], ["call", "script.call", {function: "scripts/scoring#pair", value: 1}]], [["tick.then", "call.in"]]));
        expect(generationDetails(folder)).toEqual([
            `${SCORER_BLUEPRINT} node call: scripts/scoring#pair: scripts/scoring#pair names no exported project function that takes and gives only number, boolean, string, Entity and ReadonlyVec<2> or <3> values; did you mean scripts/scoring#aimAt, scripts/scoring#log, scripts/scoring#scaled?`,
        ]);
    }, GENERATOR_TEST_TIMEOUT_MS);
});

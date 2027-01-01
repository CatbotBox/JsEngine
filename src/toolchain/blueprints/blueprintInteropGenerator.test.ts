import {describe, expect, test} from "../../engine/testing/harness";
import {checkGeneratedFiles, writeGeneratedFiles} from "../generate/generatedFiles";
import {projectTypeDiagnostics} from "../generate/projectTypeDiagnostics";
import {GENERATED_BLUEPRINTS_FOLDER} from "../projectLayout";
import {graphText} from "../testing/blueprintGraphs";
import type {Graph, GraphFunction} from "../testing/blueprintGraphs";
import {cliErrorOf} from "../testing/cliFailures";
import {ENGINE_KEEPING_PROGRAM_HOST, withProject} from "../testing/projectFixture";
import type {BlueprintCatalogFunction} from "./blueprintCatalog";
import {readBlueprintGraph} from "./blueprintsGenerator";
import {projectBlueprintCatalog} from "./projectBlueprintCatalog";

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
const PAINT_SCRIPT = "scripts/paint.ts";
const PAINT_SOURCE = [
    'import {Color} from "@jsengine/engine/rendering";',
    "",
    "export function darkened(color: Color, share?: number): Color {",
    "    return Color.packedRgb(color * (share ?? 1));",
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

function signatureOf(callable: BlueprintCatalogFunction): string {
    const parameters = callable.parameters.map(parameter => `${parameter.name}${parameter.optional ? "?" : ""}: ${parameter.type}`);
    return `${callable.key}(${[...(callable.takesWorld ? ["world"] : []), ...parameters].join(", ")}): ${callable.result ?? "void"} from ${callable.source.module}`;
}

describe("blueprint interop with project code", () => {
    test("exported functions whose types map to pins become catalog functions; tests, defaults and other signatures do not", () => {
        const files = {[SCORING_SCRIPT]: SCORING_SOURCE, [SCORING_TEST]: SCORING_TEST_SOURCE, [SCORER_BLUEPRINT]: graphText({name: "Scorer"})};
        const functions = withProject(files, project => [...projectBlueprintCatalog(project.sources(), readBlueprintGraph(project.sources(), SCORER_BLUEPRINT, [])).functions.values()]);
        expect(functions.map(signatureOf)).toEqual([
            "scripts/scoring#scaled(points: number, factor?: number): number from ../../scripts/scoring",
            "scripts/scoring#log(message: string, loud: boolean): void from ../../scripts/scoring",
            "scripts/scoring#aimAt(world, from: entity, target: vec3): vec3 from ../../scripts/scoring",
        ]);
    });

    test("graphs call project functions and raise other graphs' events, and hand-written code calls graph functions and raises their events", () => {
        const scorerGraph: Graph = {
            name: "Scorer",
            variables: [{name: "total", type: "number", default: 0}],
            nodes: [["scored", "event.custom", {event: "scored", parameters: [{name: "points", type: "number"}]}], ["add", "function.call", {function: "addPoints"}]],
            links: [["scored.then", "add.in"], ["scored.points", "add.points"]],
            functions: [ADD_POINTS],
        };
        const refereeGraph: Graph = {
            name: "Referee",
            nodes: [["tick", "event.tick"], ["self", "entity.self"], ["award", "event.raise", {event: "Scorer.scored", points: 3}], ["train", "script.call", {function: "scripts/coach#coach"}]],
            links: [["tick.then", "award.in"], ["self.entity", "award.entity"], ["award.then", "train.in"], ["self.entity", "train.player"]],
        };
        const files = {[SCORING_SCRIPT]: SCORING_SOURCE, [COACH_SCRIPT]: COACH_SOURCE, [SCORER_BLUEPRINT]: graphText(scorerGraph), [REFEREE_BLUEPRINT]: graphText(refereeGraph)};
        const generated = withProject(files, ({folder}) => writeGeneratedFiles(folder, ENGINE_KEEPING_PROGRAM_HOST, projectTypeDiagnostics));
        expect(generated.typeDiagnostics).toEqual([]);
        const [scorer, referee] = [SCORER_MODULE, REFEREE_MODULE].map(module => generated.files.find(file => file.path.endsWith(module))!.source);
        expect(scorer.includes("import {scaled} from \"../../scripts/scoring\";")).toBe(true);
        expect(scorer.includes("export function addPoints(world: World, entity: Entity, points: number): number {")).toBe(true);
        expect(scorer.includes("public static raiseScored(world: World, entity: Entity, points: number): void {")).toBe(true);
        expect(referee.includes("import {Scorer} from \"./scorer\";")).toBe(true);
        expect(referee.includes("import {coach} from \"../../scripts/coach\";")).toBe(true);
        expect(referee.includes("CallQueue")).toBe(false);
    });

    test("a project function's Color parameters and results are number pins, and the generated call passes a Color", () => {
        const graph: Graph = {
            name: "Scorer",
            nodes: [["tick", "event.tick"], ["paint", "script.call", {function: "scripts/paint#darkened", color: 255}], ["again", "script.call", {function: "scripts/paint#darkened"}]],
            links: [["tick.then", "paint.in"], ["paint.then", "again.in"], ["paint.result", "again.color"]],
        };
        const generated = withProject({[PAINT_SCRIPT]: PAINT_SOURCE, [SCORER_BLUEPRINT]: graphText(graph)}, project => ({
            functions: [...projectBlueprintCatalog(project.sources(), readBlueprintGraph(project.sources(), SCORER_BLUEPRINT, [])).functions.values()],
            files: writeGeneratedFiles(project.folder, ENGINE_KEEPING_PROGRAM_HOST, projectTypeDiagnostics),
        }));
        expect(generated.functions.map(signatureOf)).toEqual(["scripts/paint#darkened(color: number, share?: number): number from ../../scripts/paint"]);
        expect(generated.files.typeDiagnostics).toEqual([]);
        expect(generated.files.files.find(file => file.path.endsWith(SCORER_MODULE))!.source.includes("darkened(Color.packedRgb(255))")).toBe(true);
    });

    test("a graph naming a project function that no longer maps to pins fails generation naming the node and a close match", () => {
        const graph: Graph = {name: "Scorer", nodes: [["tick", "event.tick"], ["call", "script.call", {function: "scripts/scoring#pair", value: 1}]], links: [["tick.then", "call.in"]]};
        const files = {[SCORING_SCRIPT]: SCORING_SOURCE, [SCORER_BLUEPRINT]: graphText(graph)};
        expect(cliErrorOf(() => withProject(files, ({folder}) => checkGeneratedFiles(folder, ENGINE_KEEPING_PROGRAM_HOST))).details).toEqual([
            `${SCORER_BLUEPRINT} node call: scripts/scoring#pair: scripts/scoring#pair names no exported project function that takes and gives only number, boolean, string, Entity and ReadonlyVec<2> or <3> values; did you mean scripts/scoring#aimAt, scripts/scoring#log, scripts/scoring#scaled?`,
        ]);
    });
});

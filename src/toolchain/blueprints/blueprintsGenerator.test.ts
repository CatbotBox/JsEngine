import {existsSync} from "fs";
import {join} from "path";
import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import {sceneText} from "../../engine/testing/sceneDocuments";
import type {SceneEntityRecord} from "../../engine/scene/sceneDocument";
import {buildEditorWorker} from "../build/editorBuild";
import {checkGeneratedFiles, generatedFilePaths, PROJECT_GENERATED_FILES, writeGeneratedFiles} from "../generate/generatedFiles";
import type {GeneratedFiles} from "../generate/generatedFiles";
import {IncrementalGenerator} from "../generate/incrementalGenerator";
import {ProjectSources} from "../generate/projectSources";
import type {ProjectProgramHost} from "../generate/projectSources";
import {projectTypeDiagnostics} from "../generate/projectTypeDiagnostics";
import {GENERATED_BLUEPRINTS_FOLDER, GENERATED_FOLDER, GENERATED_SCHEMAS_FILE, GENERATED_SYSTEMS_FILE} from "../projectLayout";
import {REPO_ROOT} from "../repoPaths";
import type {EditorSimulation} from "../targets";
import {graphText} from "../testing/blueprintGraphs";
import type {Graph, GraphNode} from "../testing/blueprintGraphs";
import {cliErrorOf} from "../testing/cliFailures";
import {ENGINE_KEEPING_PROGRAM_HOST, ProjectFixture} from "../testing/projectFixture";
import type {ProjectFiles} from "../testing/projectFixture";
import {BLUEPRINT_PROBLEMS_ERROR, BLUEPRINTS_GENERATOR} from "./blueprintsGenerator";
import {BLUEPRINTS_GENERATED_HEADER} from "./compileBlueprint";

const HEALTH_SCRIPT = "scripts/health.ts";
const HEALTH_SOURCE = `import {Component} from "@jsengine/engine/core";\n\nexport class Health extends Component {\n    public points = 3;\n}\n`;
const TETHER_SCRIPT = "scripts/tether.ts";
const TETHER_SOURCE = `import {Component} from "@jsengine/engine/core";\n\nexport class Tether extends Component {\n    public constructor(public length: number) {\n        super();\n    }\n}\n`;
const SPINNER_BLUEPRINT = "blueprints/spinner.blueprint.json";
const SPINNER_MODULE = `${GENERATED_BLUEPRINTS_FOLDER}/spinner.ts`;
const UNSTAMPED_MODULE = `${GENERATED_BLUEPRINTS_FOLDER}/handWritten.ts`;
const FOLLOWER_BLUEPRINT = "blueprints/follower.blueprint.json";
const GHOST_PREFAB = "prefabs/ghost.prefab.json";
const PLAIN_PREFAB = "prefabs/plain.prefab.json";
const WEB_PIXELS: EditorSimulation = {target: "web", backend: "pixels"};
const TICK: GraphNode = ["tick", "event.tick"];
const SAY_ON_TICK: Pick<Graph, "nodes" | "links"> = {nodes: [TICK, ["say", "debug.print", {value: "tick"}]], links: [["tick.then", "say.in"]]};
const ORDER_SCRIPT = "scripts/order.ts";
const ORDER_SOURCE = [
    "import {BeforeTranslationSystemGroup as Early, System, SystemGroup} from \"@jsengine/engine/core\";",
    "",
    "export class LateGroup extends SystemGroup {}",
    "",
    "export class AlongsideSystem extends System {",
    "    protected override systemGroup() {",
    "        return Early;",
    "    }",
    "",
    "    onUpdate(): void {}",
    "}",
    "",
    "export class LateSystem extends System {",
    "    protected override systemGroup() {",
    "        return LateGroup;",
    "    }",
    "",
    "    onUpdate(): void {}",
    "}",
    "",
    "export class LaterSystem extends LateSystem {}",
    "",
    "export class RootSystem extends System {",
    "    onUpdate(): void {}",
    "}",
    "",
].join("\n");
const projects: ProjectFixture[] = [];

function projectWith(files: ProjectFiles): ProjectFixture {
    const project = new ProjectFixture({[HEALTH_SCRIPT]: HEALTH_SOURCE, ...files});
    projects.push(project);
    return project;
}

function check({folder}: ProjectFixture): GeneratedFiles {
    return checkGeneratedFiles(folder, ENGINE_KEEPING_PROGRAM_HOST);
}

function generate({folder}: ProjectFixture): GeneratedFiles {
    return writeGeneratedFiles(folder, ENGINE_KEEPING_PROGRAM_HOST, projectTypeDiagnostics);
}

function problemsOf(files: ProjectFiles): readonly string[] {
    const error = cliErrorOf(() => check(projectWith(files)));
    expect(error.message).toBe(BLUEPRINT_PROBLEMS_ERROR);
    return error.details;
}

function spinnerText(field: string, requires: readonly string[] = ["LocalPosition", "Health"]): string {
    return graphText({
        name: "Spinner",
        requires,
        includeDisabled: true,
        variables: [{name: "turns", type: "number", default: 0}],
        nodes: [TICK, ["nudge", "field.add", {field, value: [1, 0, 0]}], ["points", "field.get", {field: "Health.points"}], ["store", "variable.set", {variable: "turns"}]],
        links: [["tick.then", "nudge.in"], ["nudge.then", "store.in"], ["points.value", "store.value"]],
    });
}

function predictedSpawnerText(prefab: string): string {
    return graphText({name: "Spinner", predicted: true, nodes: [TICK, ["spawn", "structure.spawnPrefab", {prefab}]], links: [["tick.then", "spawn.in"]]});
}

function prefabText(components: SceneEntityRecord["components"]): string {
    return sceneText({name: "root", components});
}

function blueprintFilesOf(generated: GeneratedFiles): string[] {
    return generated.files.filter(file => file.generator === BLUEPRINTS_GENERATOR).map(file => `${file.state} ${file.path.slice(file.path.indexOf(GENERATED_BLUEPRINTS_FOLDER))}`);
}

afterEach(() => {
    for (const project of projects.splice(0)) project.dispose();
});

describe("blueprints generator", () => {
    test("a project with no blueprint files gets no blueprint sources and builds no program for them", () => {
        let programs = 0;
        const countingHost: ProjectProgramHost = {
            ...ENGINE_KEEPING_PROGRAM_HOST,
            createProgram: (...args) => {
                programs++;
                return ENGINE_KEEPING_PROGRAM_HOST.createProgram(...args);
            },
        };
        expect(BLUEPRINTS_GENERATOR.generate(ProjectSources.read(projectWith({}).folder, REPO_ROOT, countingHost))).toEqual({sources: [], warnings: []});
        expect(programs).toBe(0);
    });

    test("a blueprint generates a module the schemas and systems pick up, and removing it removes the module", () => {
        const project = projectWith({[SPINNER_BLUEPRINT]: spinnerText("LocalPosition.xyz")});
        const written = generate(project);
        expect(blueprintFilesOf(written)).toEqual([`missing ${SPINNER_MODULE}`]);
        expect(generatedFilePaths(project.folder, written)).toEqual([...PROJECT_GENERATED_FILES, SPINNER_MODULE]);
        expect(written.typeDiagnostics).toEqual([]);
        const module = project.read(SPINNER_MODULE);
        expect(module.startsWith(BLUEPRINTS_GENERATED_HEADER)).toBe(true);
        expect(module.includes(`import {Health} from "../../scripts/health";`)).toBe(true);
        expect(project.read(GENERATED_SCHEMAS_FILE).includes("Spinner")).toBe(true);
        expect(project.read(GENERATED_SYSTEMS_FILE).includes("SpinnerSystem")).toBe(true);
        expect(check(project).files.filter(file => file.state !== "upToDate").map(file => file.path)).toEqual([]);

        project.write(UNSTAMPED_MODULE, "export const handWritten = true;\n");
        project.remove(SPINNER_BLUEPRINT);
        expect(blueprintFilesOf(generate(project))).toEqual([`unused ${SPINNER_MODULE}`]);
        expect([SPINNER_MODULE, UNSTAMPED_MODULE].map(file => existsSync(join(project.folder, file)))).toEqual([false, true]);
        expect(project.read(GENERATED_SYSTEMS_FILE).includes("SpinnerSystem")).toBe(false);
    });

    test("the warm generator regenerates a blueprint project round after round and follows a graph edit", () => {
        const project = projectWith({[SPINNER_BLUEPRINT]: spinnerText("LocalPosition.xyz")});
        const generator = new IncrementalGenerator();
        const states = () => blueprintFilesOf(generator.writeGeneratedFiles([project.folder])[0]);
        expect([states(), states()]).toEqual([[`missing ${SPINNER_MODULE}`], [`upToDate ${SPINNER_MODULE}`]]);
        project.write(SPINNER_BLUEPRINT, spinnerText("LocalScale.xyz", ["Health", "LocalScale"]));
        expect(states()).toEqual([`stale ${SPINNER_MODULE}`]);
        expect(project.read(SPINNER_MODULE).includes("row.localScale.xyz")).toBe(true);
    });

    test("the editor build reports each graph problem on its own line after the summary, naming the file and the node, and writes no module", async () => {
        const project = projectWith({[SPINNER_BLUEPRINT]: spinnerText("LocalPosition.xyzw")});
        expect(await buildEditorWorker(project.folder, WEB_PIXELS, () => generate(project))).toEqual({
            ok: false,
            errors: [
                `Could not generate the files in ${GENERATED_FOLDER}/: ${BLUEPRINT_PROBLEMS_ERROR}`,
                `${SPINNER_BLUEPRINT} node nudge: LocalPosition.xyzw: LocalPosition has no field xyzw; did you mean xyz?`,
            ],
            generatedFiles: PROJECT_GENERATED_FILES,
        });
        expect(existsSync(join(project.folder, SPINNER_MODULE))).toBe(false);
    });

    test("an order setting naming a project system in another group fails generation naming the system and its group", () => {
        const after = ["AlongsideSystem", "LateSystem", "LaterSystem", "RootSystem", "MotionSystem"];
        const sameGroup = "but the graph's system runs in BeforeTranslationSystemGroup; order settings can only name systems in the same group";
        expect(problemsOf({[ORDER_SCRIPT]: ORDER_SOURCE, [SPINNER_BLUEPRINT]: graphText({name: "Spinner", after, ...SAY_ON_TICK})})).toEqual([
            `${SPINNER_BLUEPRINT}: settings.after[1]: LateSystem runs in LateGroup, ${sameGroup}`,
            `${SPINNER_BLUEPRINT}: settings.after[2]: LaterSystem runs in LateGroup, ${sameGroup}`,
            `${SPINNER_BLUEPRINT}: settings.after[3]: RootSystem runs in RootSystemGroup, ${sameGroup}`,
        ]);
    });

    test("a predicted graph's system runs in PredictedSimulationGroup, so only other predicted graphs can order themselves against it", () => {
        const follower: Graph = {name: "Follower", after: ["SpinnerSystem"], ...SAY_ON_TICK};
        const files = {[GHOST_PREFAB]: prefabText({LocalPosition: {xyz: [0, 0, 0]}, Ghost: {}}), [SPINNER_BLUEPRINT]: predictedSpawnerText(GHOST_PREFAB)};
        const generated = check(projectWith({...files, [FOLLOWER_BLUEPRINT]: graphText({...follower, predicted: true})}));
        expect(generated.files.find(file => file.path.endsWith(SPINNER_MODULE))?.source.includes("return PredictedSimulationGroup;")).toBe(true);
        expect(problemsOf({...files, [FOLLOWER_BLUEPRINT]: graphText(follower)})).toEqual([
            `${FOLLOWER_BLUEPRINT}: settings.after[0]: SpinnerSystem runs in PredictedSimulationGroup, but the graph's system runs in BeforeTranslationSystemGroup; order settings can only name systems in the same group`,
        ]);
    });

    test("a predicted graph spawning a project prefab whose root has no Ghost fails generation naming the prefab", () => {
        expect(problemsOf({[PLAIN_PREFAB]: prefabText({LocalPosition: {xyz: [0, 0, 0]}}), [SPINNER_BLUEPRINT]: predictedSpawnerText(PLAIN_PREFAB)})).toEqual([
            `${SPINNER_BLUEPRINT} node spawn: values.prefab: ${PLAIN_PREFAB} has no Ghost on its root entity, and a predicted graph spawns prefabs as ghosts; add a Ghost to its root or spawn it from a graph that is not predicted`,
        ]);
    });

    test("a predicted graph's Raycast is a warning naming the file and the node, and the graph's module is still written", () => {
        const nodes: readonly GraphNode[] = [TICK, ["ray", "physics.raycast", {origin: [0, 1, 0], direction: [0, -1, 0], maxDistance: 10}], ["say", "debug.print", {value: "hit"}]];
        const generated = check(projectWith({[SPINNER_BLUEPRINT]: graphText({name: "Spinner", predicted: true, nodes, links: [["tick.then", "ray.in"], ["ray.hit", "say.in"]]})}));
        expect(generated.warnings).toEqual([
            `${SPINNER_BLUEPRINT} node ray: settings.predicted: Raycast reads physics, which is updated once per frame and not once per predicted tick, so a replayed tick sees the same result; cast in a separate graph that is not predicted`,
        ]);
        expect(blueprintFilesOf(generated)).toEqual([`missing ${SPINNER_MODULE}`]);
    });

    test("adding a project component whose constructor needs arguments fails generation naming the node", () => {
        const nodes: readonly GraphNode[] = [TICK, ["self", "entity.self"], ["attach", "structure.addComponent", {component: "Tether"}]];
        expect(problemsOf({[TETHER_SCRIPT]: TETHER_SOURCE, [SPINNER_BLUEPRINT]: graphText({name: "Spinner", nodes, links: [["tick.then", "attach.in"], ["self.entity", "attach.entity"]]})}))
            .toEqual([`${SPINNER_BLUEPRINT} node attach: Tether: Tether needs constructor arguments, so structure.addComponent cannot create it`]);
    });

    test("a blueprint file that does not decode fails generation naming the file", () => {
        const [detail, ...others] = problemsOf({[SPINNER_BLUEPRINT]: "{\"format\": \"jsengine-blueprint\""});
        expect([detail.includes(SPINNER_BLUEPRINT), others]).toEqual([true, []]);
    });

    test("two blueprint files that would write the same module are refused", () => {
        expect(problemsOf({[SPINNER_BLUEPRINT]: spinnerText("LocalPosition.xyz"), "more/Spinner.blueprint.json": graphText({name: "OtherSpinner"})}))
            .toEqual([`more/Spinner.blueprint.json: would write ${GENERATED_BLUEPRINTS_FOLDER}/Spinner.ts, as ${SPINNER_BLUEPRINT} does; rename one of them`]);
    });
});

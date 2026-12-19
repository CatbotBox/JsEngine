import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {dirname, join} from "path";
import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import {BLUEPRINT_FILE_FORMAT, BLUEPRINT_FILE_VERSION} from "../../engine/blueprints/blueprintFile";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../../engine/scene/sceneDocument";
import {CliError} from "../cliArguments";
import {linkEnginePackages} from "../enginePackageLinks";
import {buildEditorWorker} from "../build/editorBuild";
import {checkGeneratedFiles, generatedFilePaths, PROJECT_GENERATED_FILES, writeGeneratedFiles} from "../generate/generatedFiles";
import type {GeneratedFiles} from "../generate/generatedFiles";
import {IncrementalGenerator} from "../generate/incrementalGenerator";
import {ONE_SHOT_PROGRAM_HOST, ProjectSources} from "../generate/projectSources";
import type {ProjectProgramHost} from "../generate/projectSources";
import {projectTypeDiagnostics} from "../generate/projectTypeDiagnostics";
import {GENERATED_BLUEPRINTS_FOLDER, GENERATED_FOLDER, GENERATED_SCHEMAS_FILE, GENERATED_SYSTEMS_FILE} from "../projectLayout";
import {REPO_ROOT} from "../repoPaths";
import type {EditorSimulation} from "../targets";
import {BLUEPRINT_PROBLEMS_ERROR, BLUEPRINTS_GENERATOR} from "./blueprintsGenerator";
import {BLUEPRINTS_GENERATED_HEADER} from "./compileBlueprint";

type GraphNode = readonly [id: string, type: string, values?: Readonly<Record<string, unknown>>];
type GraphLink = readonly [from: string, to: string];

const GENERATOR_TEST_TIMEOUT_MS = 60_000;
const FIXTURE_PREFIX = join(tmpdir(), "jsengine-blueprints-");
const HEALTH_SCRIPT = "scripts/health.ts";
const HEALTH_SOURCE = `import {Component} from "@jsengine/engine/core";\n\nexport class Health extends Component {\n    public points = 3;\n}\n`;
const TETHER_SCRIPT = "scripts/tether.ts";
const TETHER_SOURCE = `import {Component} from "@jsengine/engine/core";\n\nexport class Tether extends Component {\n    public constructor(public length: number) {\n        super();\n    }\n}\n`;
const SPINNER_BLUEPRINT = "blueprints/spinner.blueprint.json";
const SPINNER_MODULE = `${GENERATED_BLUEPRINTS_FOLDER}/spinner.ts`;
const UNSTAMPED_MODULE = `${GENERATED_BLUEPRINTS_FOLDER}/handWritten.ts`;
const NODE_SPACING = 240;
const WEB_PIXELS: EditorSimulation = {target: "web", backend: "pixels"};
const SPINNER_REQUIRES = ["LocalPosition", "Health"];
const TURNS_VARIABLE = {name: "turns", type: "number", default: 0};
const SHOT_VARIABLE = {name: "shot", type: "prefab", default: null};
const ENGINE_ASSET_TYPE_ENTRIES = ["AUDIO_CLIP_ASSET_TYPE_ENTRY", "MESH_ASSET_TYPE_ENTRY", "PREFAB_ASSET_TYPE_ENTRY", "SPRITE_IMAGE_ASSET_TYPE_ENTRY"];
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
const FOLLOWER_BLUEPRINT = "blueprints/follower.blueprint.json";
const GHOST_PREFAB = "prefabs/ghost.prefab.json";
const PLAIN_PREFAB = "prefabs/plain.prefab.json";
const folders: string[] = [];

function write(folder: string, path: string, text: string): void {
    mkdirSync(dirname(join(folder, path)), {recursive: true});
    writeFileSync(join(folder, path), text);
}

function projectFolder(): string {
    const folder = mkdtempSync(FIXTURE_PREFIX);
    folders.push(folder);
    linkEnginePackages(folder);
    write(folder, PROJECT_MANIFEST_FILE, JSON.stringify({name: "Blueprints"}));
    write(folder, HEALTH_SCRIPT, HEALTH_SOURCE);
    return folder;
}

function blueprintText(name: string, nodes: readonly GraphNode[], links: readonly GraphLink[], requires: readonly string[] = SPINNER_REQUIRES, after: readonly string[] = []): string {
    return JSON.stringify({
        format: BLUEPRINT_FILE_FORMAT,
        version: BLUEPRINT_FILE_VERSION,
        component: {name, category: "Spinners", requires, includeDisabled: true},
        variables: [TURNS_VARIABLE],
        settings: {after, before: [], roles: "ClientAndServer", predicted: false},
        nodes: nodes.map(([id, type, values = {}], index) => ({id, type, at: [index * NODE_SPACING, 0], values})),
        links,
        functions: [],
    });
}

function spinnerText(field: string, requires: readonly string[] = SPINNER_REQUIRES): string {
    return blueprintText("Spinner", [
        ["tick", "event.tick"],
        ["nudge", "field.add", {field, value: [1, 0, 0]}],
        ["points", "field.get", {field: "Health.points"}],
        ["store", "variable.set", {variable: "turns"}],
    ], [["tick.then", "nudge.in"], ["nudge.then", "store.in"], ["points.value", "store.value"]], requires);
}

function withVariables(text: string, variables: readonly object[]): string {
    return JSON.stringify({...JSON.parse(text), variables});
}

function predictedText(text: string): string {
    const document = JSON.parse(text);
    return JSON.stringify({...document, settings: {...document.settings, predicted: true}});
}

function prefabText(components: Readonly<Record<string, object>>): string {
    return JSON.stringify({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [{id: 1, name: "root", enabled: true, components}]});
}

function spawnerText(prefab: string): string {
    return blueprintText("Spinner", [["tick", "event.tick"], ["spawn", "structure.spawnPrefab", {prefab}]], [["tick.then", "spawn.in"]]);
}

function raycasterText(): string {
    return blueprintText("Spinner", [
        ["tick", "event.tick"],
        ["ray", "physics.raycast", {origin: [0, 1, 0], direction: [0, -1, 0], maxDistance: 10}],
        ["say", "debug.print", {value: "hit"}],
    ], [["tick.then", "ray.in"], ["ray.hit", "say.in"]]);
}

function blueprintFilesOf(generated: GeneratedFiles): string[] {
    return generated.files.filter(file => file.generator === BLUEPRINTS_GENERATOR).map(file => `${file.state} ${file.path.slice(file.path.indexOf(GENERATED_BLUEPRINTS_FOLDER))}`);
}

function generationError(generate: () => unknown): CliError | undefined {
    try {
        generate();
    } catch (error) {
        if (error instanceof CliError) return error;
        throw error;
    }
    return undefined;
}

afterEach(() => {
    for (const folder of folders.splice(0)) rmSync(folder, {recursive: true, force: true});
});

describe("blueprints generator", () => {
    test("a project with no blueprint files gets no blueprint sources and builds no program for them", () => {
        const folder = projectFolder();
        let programs = 0;
        const countingHost: ProjectProgramHost = {
            createProgram: (...args) => {
                programs++;
                return ONE_SHOT_PROGRAM_HOST.createProgram(...args);
            },
            extractFromFile: ONE_SHOT_PROGRAM_HOST.extractFromFile,
        };
        expect(BLUEPRINTS_GENERATOR.generate(ProjectSources.read(folder, REPO_ROOT, countingHost))).toEqual({sources: [], warnings: []});
        expect(programs).toBe(0);
    });

    test("a project with no blueprint files writes no blueprint module and stays current", () => {
        const folder = projectFolder();
        expect(blueprintFilesOf(writeGeneratedFiles(folder))).toEqual([]);
        expect(existsSync(join(folder, GENERATED_BLUEPRINTS_FOLDER))).toBe(false);
        const checked = checkGeneratedFiles(folder);
        expect(checked.files.filter(file => file.state !== "upToDate").map(file => file.path)).toEqual([]);
        expect(blueprintFilesOf(checked)).toEqual([]);
    }, GENERATOR_TEST_TIMEOUT_MS);

    test("a blueprint generates a module the schemas and systems pick up, and removing it removes the module", () => {
        const folder = projectFolder();
        write(folder, SPINNER_BLUEPRINT, spinnerText("LocalPosition.xyz"));
        const written = writeGeneratedFiles(folder, ONE_SHOT_PROGRAM_HOST, projectTypeDiagnostics);
        expect(blueprintFilesOf(written)).toEqual([`missing ${SPINNER_MODULE}`]);
        expect(written.typeDiagnostics).toEqual([]);
        const module = readFileSync(join(folder, SPINNER_MODULE), "utf8");
        expect(module.startsWith(BLUEPRINTS_GENERATED_HEADER)).toBe(true);
        expect(module.includes(`import {Health} from "../../scripts/health";`)).toBe(true);
        expect(readFileSync(join(folder, GENERATED_SCHEMAS_FILE), "utf8").includes("Spinner")).toBe(true);
        expect(readFileSync(join(folder, GENERATED_SYSTEMS_FILE), "utf8").includes("SpinnerSystem")).toBe(true);
        expect(checkGeneratedFiles(folder).files.filter(file => file.state !== "upToDate").map(file => file.path)).toEqual([]);

        write(folder, UNSTAMPED_MODULE, "export const handWritten = true;\n");
        rmSync(join(folder, SPINNER_BLUEPRINT));
        expect(blueprintFilesOf(checkGeneratedFiles(folder))).toEqual([`unused ${SPINNER_MODULE}`]);
        writeGeneratedFiles(folder);
        expect(existsSync(join(folder, SPINNER_MODULE))).toBe(false);
        expect(existsSync(join(folder, UNSTAMPED_MODULE))).toBe(true);
        expect(readFileSync(join(folder, GENERATED_SYSTEMS_FILE), "utf8").includes("SpinnerSystem")).toBe(false);
    }, GENERATOR_TEST_TIMEOUT_MS);

    test("the warm generator regenerates a blueprint project round after round and follows a graph edit", () => {
        const folder = projectFolder();
        write(folder, SPINNER_BLUEPRINT, spinnerText("LocalPosition.xyz"));
        const generator = new IncrementalGenerator();
        expect(blueprintFilesOf(generator.writeGeneratedFiles([folder])[0])).toEqual([`missing ${SPINNER_MODULE}`]);
        expect(blueprintFilesOf(generator.writeGeneratedFiles([folder])[0])).toEqual([`upToDate ${SPINNER_MODULE}`]);
        write(folder, SPINNER_BLUEPRINT, spinnerText("LocalScale.xyz", [...SPINNER_REQUIRES, "LocalScale"]));
        expect(blueprintFilesOf(generator.writeGeneratedFiles([folder])[0])).toEqual([`stale ${SPINNER_MODULE}`]);
        expect(readFileSync(join(folder, SPINNER_MODULE), "utf8").includes("row.localScale.xyz")).toBe(true);
    }, GENERATOR_TEST_TIMEOUT_MS);

    test("graph problems fail generation with details naming the file and the node", () => {
        const folder = projectFolder();
        write(folder, SPINNER_BLUEPRINT, spinnerText("LocalPosition.xyzw"));
        const error = generationError(() => writeGeneratedFiles(folder));
        expect(error?.message).toBe(BLUEPRINT_PROBLEMS_ERROR);
        expect(error?.details).toEqual([`${SPINNER_BLUEPRINT} node nudge: LocalPosition.xyzw: LocalPosition has no field xyzw; did you mean xyz?`]);
        expect(existsSync(join(folder, SPINNER_MODULE))).toBe(false);
    }, GENERATOR_TEST_TIMEOUT_MS);

    test("the editor build reports each graph problem on its own line after the summary", async () => {
        const folder = projectFolder();
        write(folder, SPINNER_BLUEPRINT, spinnerText("LocalPosition.xyzw"));
        const report = await buildEditorWorker(folder, WEB_PIXELS);
        expect(report.ok).toBe(false);
        expect(report.ok ? [] : report.errors).toEqual([
            `Could not generate the files in ${GENERATED_FOLDER}/: ${BLUEPRINT_PROBLEMS_ERROR}`,
            `${SPINNER_BLUEPRINT} node nudge: LocalPosition.xyzw: LocalPosition has no field xyzw; did you mean xyz?`,
        ]);
        expect(report.generatedFiles).toEqual(PROJECT_GENERATED_FILES);
    }, GENERATOR_TEST_TIMEOUT_MS);

    test("the generated file list holds each blueprint module next to the fixed generated files", () => {
        const folder = projectFolder();
        write(folder, SPINNER_BLUEPRINT, spinnerText("LocalPosition.xyz"));
        const paths = generatedFilePaths(folder, writeGeneratedFiles(folder));
        expect(paths.slice(0, PROJECT_GENERATED_FILES.length)).toEqual([...PROJECT_GENERATED_FILES]);
        expect(paths.slice(PROJECT_GENERATED_FILES.length)).toEqual([SPINNER_MODULE]);
    }, GENERATOR_TEST_TIMEOUT_MS);

    test("an order setting naming a project system in another group fails generation naming the system and its group", () => {
        const folder = projectFolder();
        write(folder, ORDER_SCRIPT, ORDER_SOURCE);
        const ordered = ["AlongsideSystem", "LateSystem", "LaterSystem", "RootSystem", "MotionSystem"];
        write(folder, SPINNER_BLUEPRINT, blueprintText("Spinner", [["tick", "event.tick"], ["say", "debug.print", {value: "tick"}]], [["tick.then", "say.in"]], SPINNER_REQUIRES, ordered));
        const error = generationError(() => checkGeneratedFiles(folder));
        const sameGroup = "but the graph's system runs in BeforeTranslationSystemGroup; order settings can only name systems in the same group";
        expect(error?.details).toEqual([
            `${SPINNER_BLUEPRINT}: settings.after[1]: LateSystem runs in LateGroup, ${sameGroup}`,
            `${SPINNER_BLUEPRINT}: settings.after[2]: LaterSystem runs in LateGroup, ${sameGroup}`,
            `${SPINNER_BLUEPRINT}: settings.after[3]: RootSystem runs in RootSystemGroup, ${sameGroup}`,
        ]);
    }, GENERATOR_TEST_TIMEOUT_MS);

    test("a predicted graph's system runs in PredictedSimulationGroup, so only other predicted graphs can order themselves against it", () => {
        const folder = projectFolder();
        write(folder, GHOST_PREFAB, prefabText({LocalPosition: {xyz: [0, 0, 0]}, Ghost: {}}));
        write(folder, SPINNER_BLUEPRINT, predictedText(spawnerText(GHOST_PREFAB)));
        const followerNodes: readonly GraphNode[] = [["tick", "event.tick"], ["say", "debug.print", {value: "tick"}]];
        const follower = blueprintText("Follower", followerNodes, [["tick.then", "say.in"]], SPINNER_REQUIRES, ["SpinnerSystem"]);
        write(folder, FOLLOWER_BLUEPRINT, predictedText(follower));
        writeGeneratedFiles(folder);
        expect(readFileSync(join(folder, SPINNER_MODULE), "utf8").includes("return PredictedSimulationGroup;")).toBe(true);
        write(folder, FOLLOWER_BLUEPRINT, follower);
        expect(generationError(() => checkGeneratedFiles(folder))?.details).toEqual([
            `${FOLLOWER_BLUEPRINT}: settings.after[0]: SpinnerSystem runs in PredictedSimulationGroup, but the graph's system runs in BeforeTranslationSystemGroup; order settings can only name systems in the same group`,
        ]);
    }, GENERATOR_TEST_TIMEOUT_MS);

    test("a predicted graph spawning a project prefab whose root has no Ghost fails generation naming the prefab", () => {
        const folder = projectFolder();
        write(folder, PLAIN_PREFAB, prefabText({LocalPosition: {xyz: [0, 0, 0]}}));
        write(folder, SPINNER_BLUEPRINT, predictedText(spawnerText(PLAIN_PREFAB)));
        expect(generationError(() => checkGeneratedFiles(folder))?.details).toEqual([
            `${SPINNER_BLUEPRINT} node spawn: values.prefab: ${PLAIN_PREFAB} has no Ghost on its root entity, and a predicted graph spawns prefabs as ghosts; add a Ghost to its root or spawn it from a graph that is not predicted`,
        ]);
        write(folder, SPINNER_BLUEPRINT, spawnerText(PLAIN_PREFAB));
        expect(generationError(() => checkGeneratedFiles(folder))?.details).toEqual(undefined);
    }, GENERATOR_TEST_TIMEOUT_MS);

    test("a predicted graph's Raycast is a warning naming the file and the node, and the graph's module is still written", () => {
        const folder = projectFolder();
        write(folder, SPINNER_BLUEPRINT, predictedText(raycasterText()));
        const written = writeGeneratedFiles(folder);
        expect(written.warnings.filter(warning => warning.startsWith(SPINNER_BLUEPRINT))).toEqual([
            `${SPINNER_BLUEPRINT} node ray: settings.predicted: Raycast reads physics, which is updated once per frame and not once per predicted tick, so a replayed tick sees the same result; cast in a separate graph that is not predicted`,
        ]);
        expect(readFileSync(join(folder, SPINNER_MODULE), "utf8").includes("Casts.raycast(")).toBe(true);
        write(folder, SPINNER_BLUEPRINT, raycasterText());
        expect(writeGeneratedFiles(folder).warnings.filter(warning => warning.startsWith(SPINNER_BLUEPRINT))).toEqual([]);
    }, GENERATOR_TEST_TIMEOUT_MS);

    test("adding a project component whose constructor needs arguments fails generation naming the node", () => {
        const folder = projectFolder();
        write(folder, TETHER_SCRIPT, TETHER_SOURCE);
        const nodes: readonly GraphNode[] = [["tick", "event.tick"], ["self", "entity.self"], ["attach", "structure.addComponent", {component: "Tether"}]];
        write(folder, SPINNER_BLUEPRINT, blueprintText("Spinner", nodes, [["tick.then", "attach.in"], ["self.entity", "attach.entity"]]));
        const error = generationError(() => checkGeneratedFiles(folder));
        expect(error?.details).toEqual([`${SPINNER_BLUEPRINT} node attach: Tether: Tether needs constructor arguments, so structure.addComponent cannot create it`]);
    }, GENERATOR_TEST_TIMEOUT_MS);

    test("a graph whose only asset variable is a prefab brings the prefab asset type and no other engine asset type", () => {
        const folder = projectFolder();
        write(folder, SPINNER_BLUEPRINT, withVariables(spinnerText("LocalPosition.xyz"), [TURNS_VARIABLE, SHOT_VARIABLE]));
        writeGeneratedFiles(folder);
        const schemas = readFileSync(join(folder, GENERATED_SCHEMAS_FILE), "utf8");
        expect(readFileSync(join(folder, SPINNER_MODULE), "utf8").includes(`.prefab("shot")`)).toBe(true);
        expect(ENGINE_ASSET_TYPE_ENTRIES.filter(entry => schemas.includes(entry))).toEqual(["PREFAB_ASSET_TYPE_ENTRY"]);
    }, GENERATOR_TEST_TIMEOUT_MS);

    test("a blueprint file that does not decode fails generation naming the file", () => {
        const folder = projectFolder();
        write(folder, SPINNER_BLUEPRINT, "{\"format\": \"jsengine-blueprint\"");
        const error = generationError(() => checkGeneratedFiles(folder));
        expect(error?.message).toBe(BLUEPRINT_PROBLEMS_ERROR);
        expect(error?.details.length).toBe(1);
        expect(error?.details[0].includes(SPINNER_BLUEPRINT)).toBe(true);
    });

    test("two blueprint files that would write the same module are refused", () => {
        const folder = projectFolder();
        write(folder, SPINNER_BLUEPRINT, spinnerText("LocalPosition.xyz"));
        write(folder, "more/Spinner.blueprint.json", blueprintText("OtherSpinner", [], []));
        const error = generationError(() => checkGeneratedFiles(folder));
        expect(error?.details).toEqual([`more/Spinner.blueprint.json: would write ${GENERATED_BLUEPRINTS_FOLDER}/Spinner.ts, as ${SPINNER_BLUEPRINT} does; rename one of them`]);
    });
});

import {describe, expect, test} from "../../engine/testing/harness";
import {DATA_ASSET_FORMAT, DATA_ASSET_VERSION} from "../../engine/scene/dataAssetDocument";
import {dataAssetText} from "../../engine/testing/sceneDocuments";
import {ENGINE_KEEPING_PROGRAM_HOST, withProject} from "../testing/projectFixture";
import {writeGeneratedFiles} from "./generatedFiles";
import type {ProjectGeneration} from "./generatedFiles";
import {IncrementalGenerator} from "./incrementalGenerator";
import {ProjectTypeChecks, projectTypeDiagnostics} from "./projectTypeDiagnostics";

const DIAGNOSTICS_TEST_TIMEOUT_MS = 60_000;
const CONFIG_FILE = "assets/config.asset.json";
const RULES_FILE = "scripts/rules.ts";
const RULES_SCRIPT = `import type {GameConfig} from "../generated/resources";\n\nexport function startLives(config: GameConfig): number {\n    return config.lives + config.speed;\n}\n`;
const REMOVED_KEY_DIAGNOSTIC = `${RULES_FILE}:4:19 Property 'lives' does not exist on type 'GameConfig'.`;
const INPUT_FILE = "assets/input.asset.json";
const CONTROLS_FILE = "scripts/controls.ts";
const CONTROLS_SCRIPT = `import {projectInputActionNames} from "../generated/inputActions";\n\nexport const JUMP_ACTION: string = projectInputActionNames.jump;\n`;
const REMOVED_ACTION_DIAGNOSTIC = `${CONTROLS_FILE}:3:60 Property 'jump' does not exist on type '{ readonly duck: "duck"; }'.`;
const MANIFEST = {name: "Diagnostics", resources: [{type: "GameConfig", path: CONFIG_FILE}]};
const INPUT_MANIFEST = {name: "Diagnostics", resources: [{type: "InputMap", path: INPUT_FILE}]};

function configText(schema: Readonly<Record<string, string>>, fields: Readonly<Record<string, number>>): string {
    return JSON.stringify({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: "GameConfig", schema, fields});
}

function inputText(action: string): string {
    return dataAssetText("InputMap", {actions: [{name: action}]});
}

const BOTH_KEYS = configText({speed: "number", lives: "integer"}, {speed: 1, lives: 3});
const REMOVED_KEY = configText({speed: "number"}, {speed: 1});

describe("project type diagnostics", () => {
    test("a script reading a removed config key is reported with its file, line and column until the key is back", () => {
        withProject({[CONFIG_FILE]: BOTH_KEYS, [RULES_FILE]: RULES_SCRIPT}, project => {
            const generator = new IncrementalGenerator(), checks = new ProjectTypeChecks();
            const diagnose = () => generator.writeGeneratedFiles([project.folder], checks.diagnosticsOf)[0].typeDiagnostics;
            expect(diagnose()).toEqual([]);
            project.write(CONFIG_FILE, REMOVED_KEY);
            expect(diagnose()).toEqual([REMOVED_KEY_DIAGNOSTIC]);
            expect(diagnose()).toEqual([REMOVED_KEY_DIAGNOSTIC]);
            project.write(CONFIG_FILE, BOTH_KEYS);
            expect(diagnose()).toEqual([]);
        }, MANIFEST);
    }, DIAGNOSTICS_TEST_TIMEOUT_MS);

    test("a one-shot generation reports the same diagnostic, and none unless asked", () => {
        withProject({[CONFIG_FILE]: REMOVED_KEY, [RULES_FILE]: RULES_SCRIPT}, ({folder}) => {
            expect(writeGeneratedFiles(folder, undefined, projectTypeDiagnostics).typeDiagnostics).toEqual([REMOVED_KEY_DIAGNOSTIC]);
            expect(writeGeneratedFiles(folder, ENGINE_KEEPING_PROGRAM_HOST).typeDiagnostics).toBeUndefined();
        }, MANIFEST);
    }, DIAGNOSTICS_TEST_TIMEOUT_MS);

    test("a script using a generated module is checked against the module this generation wrote", () => {
        const generator = new IncrementalGenerator(), checks = new ProjectTypeChecks();
        const generations: readonly ProjectGeneration[] = [
            folder => generator.writeGeneratedFiles([folder], checks.diagnosticsOf)[0],
            folder => writeGeneratedFiles(folder, ENGINE_KEEPING_PROGRAM_HOST, projectTypeDiagnostics),
        ];
        for (const generate of generations) {
            withProject({[INPUT_FILE]: inputText("jump"), [CONTROLS_FILE]: CONTROLS_SCRIPT}, project => {
                expect(generate(project.folder).typeDiagnostics).toEqual([]);
                project.write(INPUT_FILE, inputText("duck"));
                expect(generate(project.folder).typeDiagnostics).toEqual([REMOVED_ACTION_DIAGNOSTIC]);
                project.write(INPUT_FILE, inputText("jump"));
                expect(generate(project.folder).typeDiagnostics).toEqual([]);
            }, INPUT_MANIFEST);
        }
    }, DIAGNOSTICS_TEST_TIMEOUT_MS);
});

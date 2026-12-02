import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {dirname, join} from "path";
import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {DATA_ASSET_FORMAT, DATA_ASSET_VERSION} from "../../engine/scene/dataAssetDocument";
import {linkEnginePackages} from "../enginePackageLinks";
import {writeGeneratedFiles} from "./generatedFiles";
import {IncrementalGenerator} from "./incrementalGenerator";
import {ProjectTypeChecks, projectTypeDiagnostics} from "./projectTypeDiagnostics";

const DIAGNOSTICS_TEST_TIMEOUT_MS = 60_000;
const FIXTURE_PREFIX = join(tmpdir(), "jsengine-type-diagnostics-");
const CONFIG_FILE = "assets/config.asset.json";
const RULES_FILE = "scripts/rules.ts";
const RULES_SCRIPT = `import type {GameConfig} from "../generated/config";\n\nexport function startLives(config: GameConfig): number {\n    return config.lives + config.speed;\n}\n`;
const REMOVED_KEY_DIAGNOSTIC = `${RULES_FILE}:4:19 Property 'lives' does not exist on type 'GameConfig'.`;
const folders: string[] = [];

function configText(schema: Readonly<Record<string, string>>, fields: Readonly<Record<string, number>>): string {
    return JSON.stringify({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: "GameConfig", schema, fields});
}

function write(folder: string, path: string, text: string): void {
    mkdirSync(dirname(join(folder, path)), {recursive: true});
    writeFileSync(join(folder, path), text);
}

function projectFolder(): string {
    const folder = mkdtempSync(FIXTURE_PREFIX);
    folders.push(folder);
    linkEnginePackages(folder);
    write(folder, PROJECT_MANIFEST_FILE, JSON.stringify({name: "Diagnostics", resources: [{type: "GameConfig", path: CONFIG_FILE}]}));
    write(folder, CONFIG_FILE, configText({speed: "number", lives: "integer"}, {speed: 1, lives: 3}));
    write(folder, RULES_FILE, RULES_SCRIPT);
    return folder;
}

afterEach(() => {
    for (const folder of folders.splice(0)) rmSync(folder, {recursive: true, force: true});
});

describe("project type diagnostics", () => {
    test("a script reading a removed config key is reported with its file, line and column", () => {
        const folder = projectFolder();
        const generator = new IncrementalGenerator();
        const checks = new ProjectTypeChecks();
        const diagnose = () => generator.writeGeneratedFiles([folder], checks.diagnosticsOf)[0].typeDiagnostics;
        expect(diagnose()).toEqual([]);
        write(folder, CONFIG_FILE, configText({speed: "number"}, {speed: 1}));
        expect(diagnose()).toEqual([REMOVED_KEY_DIAGNOSTIC]);
        expect(diagnose()).toEqual([REMOVED_KEY_DIAGNOSTIC]);
        write(folder, CONFIG_FILE, configText({speed: "number", lives: "integer"}, {speed: 1, lives: 3}));
        expect(diagnose()).toEqual([]);
    }, DIAGNOSTICS_TEST_TIMEOUT_MS);

    test("a one-shot generation reports the same diagnostic, and none unless asked", () => {
        const folder = projectFolder();
        write(folder, CONFIG_FILE, configText({speed: "number"}, {speed: 1}));
        expect(writeGeneratedFiles(folder, undefined, projectTypeDiagnostics).typeDiagnostics).toEqual([REMOVED_KEY_DIAGNOSTIC]);
        expect(writeGeneratedFiles(folder).typeDiagnostics).toBeUndefined();
    }, DIAGNOSTICS_TEST_TIMEOUT_MS);
});

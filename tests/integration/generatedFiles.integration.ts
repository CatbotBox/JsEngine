import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "fs";
import {dirname, join, resolve} from "path";
import {PROJECT_MANIFEST_FILE} from "../../src/engine/project/projectManifest";
import {runCli} from "../../src/toolchain/cli";
import {EXIT_FAILURE, EXIT_SUCCESS} from "../../src/toolchain/cliArguments";
import {checkGeneratedFiles} from "../../src/toolchain/generate/generatedFiles";
import {generatedFileHeader} from "../../src/toolchain/generate/generatedHeader";
import {SCHEMAS_GENERATOR_NAME, SCHEMAS_GENERATOR_VERSION} from "../../src/toolchain/generate/schemas";
import {GENERATED_SCHEMAS_FILE, generatedBackendSystemsFile, SERVER_MAIN_FILE} from "../../src/toolchain/projectLayout";
import {expect, finishTest, TestEnd} from "../support/integrationReport";

const FIXTURE_PARENT = join(resolve(__dirname, "..", ".."), "dist");
const FIXTURE_PREFIX = "generatedFiles-fixture-";
const HAND_EDIT = "// edited by hand\r\n";
const CELLS_SYSTEMS_FILE = generatedBackendSystemsFile("cells");
const CURRENT_HEADER = generatedFileHeader(SCHEMAS_GENERATOR_NAME, SCHEMAS_GENERATOR_VERSION);
const OTHER_HEADER = generatedFileHeader(SCHEMAS_GENERATOR_NAME, SCHEMAS_GENERATOR_VERSION + 1);
const FIXTURE_FILES: Readonly<Record<string, string>> = {
    "game.ts": `import {Component} from "@jsengine/engine/core";\nexport class Health extends Component {\n    public current = 3;\n}\n`,
    "backend/cells/cellsHealthSystem.ts": `import {System} from "@jsengine/engine/core";\nexport class CellsHealthSystem extends System {\n}\n`,
};

function write(folder: string, path: string, text: string): void {
    mkdirSync(dirname(join(folder, path)), {recursive: true});
    writeFileSync(join(folder, path), text);
}

function writeManifest(folder: string, targets: object): void {
    write(folder, PROJECT_MANIFEST_FILE, JSON.stringify({name: "Generated files fixture", targets}));
}

function outdatedFiles(folder: string): string {
    return checkGeneratedFiles(folder).files.filter(file => file.state !== "upToDate").map(file => `${file.state} ${file.path.slice(folder.length + 1)}`).join(", ");
}

async function checkLifecycle(folder: string): Promise<void> {
    const generate = (...options: readonly string[]) => runCli(["generate", ...options, "--project", folder]);
    writeManifest(folder, {terminal: {}, server: {}});
    for (const [path, text] of Object.entries(FIXTURE_FILES)) write(folder, path, text);
    expect(await generate("--check") === EXIT_FAILURE, "--check fails while the generated files are missing");
    expect(await generate() === EXIT_SUCCESS && existsSync(join(folder, SERVER_MAIN_FILE)), `generate writes the files, ${SERVER_MAIN_FILE} for the server target among them`);
    expect(await generate("--check") === EXIT_SUCCESS, "--check passes on the files generate wrote");

    const schemas = readFileSync(join(folder, GENERATED_SCHEMAS_FILE), "utf8"), cells = readFileSync(join(folder, CELLS_SYSTEMS_FILE), "utf8");
    write(folder, GENERATED_SCHEMAS_FILE, schemas.replace(CURRENT_HEADER, OTHER_HEADER));
    write(folder, CELLS_SYSTEMS_FILE, cells + HAND_EDIT);
    writeManifest(folder, {terminal: {}});
    const outdated = outdatedFiles(folder);
    expect(outdated === `otherVersion ${GENERATED_SCHEMAS_FILE}, stale ${CELLS_SYSTEMS_FILE}, unused ${SERVER_MAIN_FILE}`,
        `a file of another generator version, a hand-edited one and one no target needs are told apart (${outdated})`);
    expect(await generate("--check") === EXIT_FAILURE, "--check fails on outdated files");

    expect(await generate() === EXIT_SUCCESS && outdatedFiles(folder) === "", "generate brings every outdated file up to date");
    const isRestored = readFileSync(join(folder, GENERATED_SCHEMAS_FILE), "utf8") === schemas && readFileSync(join(folder, CELLS_SYSTEMS_FILE), "utf8") === cells;
    expect(isRestored && !existsSync(join(folder, SERVER_MAIN_FILE)), `it rewrites the outdated files and removes the unused ${SERVER_MAIN_FILE}`);
    expect(await runCli(["generate", "--check", "--project", join(folder, "missing")]) !== EXIT_SUCCESS, "a folder without a manifest is refused");
}

async function main(): Promise<void> {
    mkdirSync(FIXTURE_PARENT, {recursive: true});
    const folder = mkdtempSync(join(FIXTURE_PARENT, FIXTURE_PREFIX));
    try {
        await checkLifecycle(folder);
    } finally {
        rmSync(folder, {recursive: true, force: true});
    }
    finishTest("generated file checks", TestEnd.WhenIdle);
}

void main();

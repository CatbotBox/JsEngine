import {basename, join} from "path";
import {describe, expect, test} from "../../engine/testing/harness";
import {DISK_FILE_SYSTEM} from "../files/diskFileSystem";
import {MemoryFileSystem} from "../files/memoryFileSystem";
import {checkGeneratedFiles} from "../generate/generatedFiles";
import type {GeneratedFiles} from "../generate/generatedFiles";
import {IncrementalGenerator} from "../generate/incrementalGenerator";
import {ProjectTypeChecks} from "../generate/projectTypeDiagnostics";
import {documentPathsUnder} from "../projectDocuments";
import {REPO_ROOT} from "../repoPaths";
import {mountEngineSources, readEngineSources} from "./engineSources";

const GENERATION_TIMEOUT_MS = 120_000;
const MEMORY_PROJECTS_FOLDER = join(REPO_ROOT, "projects-only-in-memory");
const PROJECTS: readonly string[] = ["docs/examples/first-game", "docs/examples/first-game-blueprints", "demo/marble"];
const COINS_SCRIPT = "scripts/coins.ts";
const COIN_VALUE = "public value = 1;";
const COIN_LABEL = "public label = \"gold\";";
const COIN_VALUE_OF_WRONG_TYPE = "public value: string = 1;";

const engineSources = readEngineSources();

function memoryWith(projectPath: string): {readonly fileSystem: MemoryFileSystem; readonly folder: string} {
    const fileSystem = new MemoryFileSystem(), source = join(REPO_ROOT, projectPath), folder = join(MEMORY_PROJECTS_FOLDER, basename(projectPath));
    mountEngineSources(fileSystem, engineSources);
    for (const path of documentPathsUnder(source, () => true)) fileSystem.writeText(join(folder, path), DISK_FILE_SYSTEM.readText(join(source, path)));
    return {fileSystem, folder};
}

function sourcesByFile(folder: string, {files}: GeneratedFiles): Record<string, string> {
    return Object.fromEntries(files.map(file => [file.path.slice(folder.length), file.source]));
}

describe("generating a project held in memory", () => {
    for (const projectPath of PROJECTS) {
        test(`${projectPath} gets the files it gets on disk, without reading the disk`, () => {
            const {fileSystem, folder} = memoryWith(projectPath), onDisk = join(REPO_ROOT, projectPath);
            const typeChecks = new ProjectTypeChecks();
            const [generated] = new IncrementalGenerator(fileSystem).writeGeneratedFiles([folder], typeChecks.diagnosticsOf);
            expect(sourcesByFile(folder, generated)).toEqual(sourcesByFile(onDisk, checkGeneratedFiles(onDisk)));
            expect(generated.typeDiagnostics).toEqual([]);
            for (const file of generated.files) expect(fileSystem.readText(file.path)).toBe(file.source);
        }, GENERATION_TIMEOUT_MS);
    }

    test("a changed script is generated and checked again", () => {
        const {fileSystem, folder} = memoryWith("docs/examples/first-game"), typeChecks = new ProjectTypeChecks();
        const generator = new IncrementalGenerator(fileSystem), script = join(folder, COINS_SCRIPT), text = fileSystem.readText(script);
        const regenerate = () => generator.writeGeneratedFiles([folder], typeChecks.diagnosticsOf)[0];
        regenerate();
        fileSystem.writeText(script, text.replace(COIN_VALUE, COIN_VALUE + COIN_LABEL));
        expect(regenerate().files.filter(file => file.state !== "upToDate").map(file => basename(file.path))).toEqual(["schemas.ts"]);
        fileSystem.writeText(script, text.replace(COIN_VALUE, COIN_VALUE_OF_WRONG_TYPE));
        expect(regenerate().typeDiagnostics?.length).toBeGreaterThan(0);
    }, GENERATION_TIMEOUT_MS);
});

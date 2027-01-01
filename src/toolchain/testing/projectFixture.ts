import {mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {dirname, join} from "path";
import * as ts from "typescript";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {linkEnginePackages} from "../enginePackageLinks";
import type {GeneratorOutput} from "../generate/generatedHeader";
import {DISK_FILE_SYSTEM} from "../files/diskFileSystem";
import {compilerHostOf} from "../generate/compilerHost";
import {overlaidCompilerHost, ProgramOverlay} from "../generate/programOverlay";
import {isInside, ONE_SHOT_PROGRAM_HOST, projectCompilerOptions, ProjectSources} from "../generate/projectSources";
import type {ProjectProgramHost} from "../generate/projectSources";
import {REPO_ROOT} from "../repoPaths";

const FIXTURE_PREFIX = join(tmpdir(), "jsengine-fixture-");
const ENGINE_FOLDER = realpathSync(REPO_ROOT);
const NAMED_MANIFEST = {name: "Fixture"};
const parsedEngineFiles = new Map<string, ts.SourceFile | undefined>();

export type ProjectFiles = Readonly<Record<string, string>>;

function engineKeepingHost(): ts.CompilerHost {
    const host = compilerHostOf(DISK_FILE_SYSTEM);
    return {
        ...host,
        getSourceFile: (fileName, creation, onError, shouldCreateNewSourceFile) => {
            if (!isInside(ENGINE_FOLDER, fileName)) return host.getSourceFile(fileName, creation, onError, shouldCreateNewSourceFile);
            if (!parsedEngineFiles.has(fileName)) parsedEngineFiles.set(fileName, host.getSourceFile(fileName, creation, onError, shouldCreateNewSourceFile));
            return parsedEngineFiles.get(fileName);
        },
    };
}

export const ENGINE_KEEPING_PROGRAM_HOST: ProjectProgramHost = {
    fileSystem: DISK_FILE_SYSTEM,
    createProgram: (rootNames, options, overlay) => ts.createProgram({rootNames, options, host: overlaidCompilerHost(engineKeepingHost(), overlay)}),
    extractFromFile: ONE_SHOT_PROGRAM_HOST.extractFromFile,
    rereadChangedFiles: ONE_SHOT_PROGRAM_HOST.rereadChangedFiles,
};

export function programOf(files: readonly string[]): ts.Program {
    return ENGINE_KEEPING_PROGRAM_HOST.createProgram(files, projectCompilerOptions(), new ProgramOverlay(DISK_FILE_SYSTEM.isCaseSensitive));
}

export function writeFileUnder(folder: string, path: string, text: string): void {
    const target = join(folder, path);
    mkdirSync(dirname(target), {recursive: true});
    writeFileSync(target, text);
}

export class ProjectFixture {
    public readonly folder = mkdtempSync(FIXTURE_PREFIX);

    public constructor(files: ProjectFiles = {}, manifest: object = NAMED_MANIFEST) {
        linkEnginePackages(this.folder);
        this.write(PROJECT_MANIFEST_FILE, JSON.stringify(manifest));
        for (const [path, text] of Object.entries(files)) this.write(path, text);
    }

    public write(path: string, text: string): void {
        writeFileUnder(this.folder, path, text);
    }

    public read(path: string): string {
        return readFileSync(join(this.folder, path), "utf8");
    }

    public remove(path: string): void {
        rmSync(join(this.folder, path));
    }

    public sources(): ProjectSources {
        return ProjectSources.read(this.folder, REPO_ROOT, ENGINE_KEEPING_PROGRAM_HOST);
    }

    public dispose(): void {
        rmSync(this.folder, {recursive: true, force: true});
    }
}

export function withProject<Result>(files: ProjectFiles, body: (project: ProjectFixture) => Result, manifest?: object): Result {
    const project = new ProjectFixture(files, manifest);
    try {
        return body(project);
    } finally {
        project.dispose();
    }
}

export function sourceOf(output: GeneratorOutput, file: string): string {
    const generated = output.sources.find(source => source.file === file);
    if (generated === undefined) throw new Error(`no ${file} was generated`);
    return generated.source;
}

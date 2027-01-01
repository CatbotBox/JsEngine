import {dirname, isAbsolute, join, relative, resolve} from "path";
import * as ts from "typescript";
import {PROJECTS_MANIFEST_KEY} from "../../engine/project/hostedProjectPaths";
import type {ProjectManifest} from "../../engine/project/projectManifest";
import {CliError} from "../cliArguments";
import {DISK_FILE_SYSTEM} from "../files/diskFileSystem";
import type {ToolchainFileSystem} from "../files/toolchainFileSystem";
import {displayPath, hasProjectManifest, readProjectManifest} from "../project";
import {ENGINE_IMPORT_PREFIX, GENERATED_FOLDER} from "../projectLayout";
import {PROJECT_COMPILER_SETTINGS} from "../compilerSettings";
import {ProjectReach} from "../projectReach";
import {entryPointSegments, isPublicEntryPoint} from "../publicEntryPoints";
import type {GeneratedSource} from "./generatedHeader";
import {compilerHostOf} from "./compilerHost";
import {overlaidCompilerHost, ProgramOverlay} from "./programOverlay";

export const SOURCE_EXTENSION_PATTERN = /\.tsx?$/;
export const DEFAULT_EXPORT_NAME = "default";

const EXCLUDED_FILE_SUFFIXES: readonly string[] = [".test.ts", ".test.tsx", ".d.ts"];
const EXCLUDED_DIRECTORY_NAMES: ReadonlySet<string> = new Set([".jsengine", "node_modules"]);
const SOURCE_PATH = ["src"];
const ENGINE_SOURCE_PATH = [...SOURCE_PATH, "engine"];
const BACKENDS_SOURCE_PATH = [...SOURCE_PATH, "backends"];
const RELATIVE_IMPORT_PREFIX = "./";
const PARENT_IMPORT_PREFIX = "../";
const ENGINE_SOURCE_SEGMENT = "/src/engine/";
const ENGINE_ROOT_ENTRY_POINT = "engine";
const RESOLUTION_PROBE_FILE = "index.ts";
const SETTINGS_BASE_PATH = ".";
const NO_HOSTED_PROJECTS: readonly string[] = [];

export interface ExportReference {
    readonly fileName: string;
    readonly exportName: string;
}

export interface ExportedClass {
    readonly symbol: ts.Symbol;
    readonly declaration: ts.ClassDeclaration;
    readonly className: string;
    readonly reference: ExportReference;
    readonly relativeFile: string;
    readonly isDefaultExport: boolean;
    readonly isAbstract: boolean;
}

export type CacheableFileExtraction<T> = (sources: ProjectSources, file: string) => T;

export interface HostedProjectSources {
    readonly path: string;
    readonly sources: ProjectSources;
}

export interface ProjectProgramHost {
    readonly fileSystem: ToolchainFileSystem;

    createProgram(rootNames: readonly string[], options: ts.CompilerOptions, overlay: ProgramOverlay): ts.Program;
    extractFromFile<T>(sources: ProjectSources, file: string, extraction: CacheableFileExtraction<T>): T;
    rereadChangedFiles(): void;
    forHostedProject?(projectFolder: string): ProjectProgramHost;
}

export function oneShotProgramHost(fileSystem: ToolchainFileSystem): ProjectProgramHost {
    return {
        fileSystem,
        createProgram: (rootNames, options, overlay) => ts.createProgram({rootNames, options, host: overlaidCompilerHost(compilerHostOf(fileSystem), overlay)}),
        extractFromFile: (sources, file, extraction) => extraction(sources, file),
        rereadChangedFiles: () => undefined,
    };
}

export const ONE_SHOT_PROGRAM_HOST = oneShotProgramHost(DISK_FILE_SYSTEM);

export function toPosix(path: string): string {
    return path.replace(/\\/g, "/");
}

export function isInside(directory: string, target: string): boolean {
    const path = relative(directory, target);
    return path !== "" && !path.startsWith("..") && !isAbsolute(path);
}

export function compareText(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0;
}

function isProjectSourceFile(name: string): boolean {
    const isSource = SOURCE_EXTENSION_PATTERN.test(name);
    const isExcluded = EXCLUDED_FILE_SUFFIXES.some(suffix => name.endsWith(suffix));
    return isSource && !isExcluded;
}

export function listProjectFiles(projectFolder: string, include: (name: string) => boolean, fileSystem: ToolchainFileSystem = DISK_FILE_SYSTEM): string[] {
    const found: string[] = [];
    const generatedFolder = join(projectFolder, GENERATED_FOLDER);
    const visit = (directory: string): void => {
        for (const entry of fileSystem.entriesOf(directory)) {
            const path = join(directory, entry.name);
            if (entry.isDirectory()) {
                if (!EXCLUDED_DIRECTORY_NAMES.has(entry.name) && path !== generatedFolder && !hasProjectManifest(path, fileSystem)) visit(path);
            } else if (include(entry.name)) {
                found.push(path);
            }
        }
    };
    visit(projectFolder);
    return found.sort((a, b) => compareText(toPosix(relative(projectFolder, a)), toPosix(relative(projectFolder, b))));
}

export function discoverProjectFiles(projectFolder: string, fileSystem: ToolchainFileSystem): string[] {
    return listProjectFiles(projectFolder, isProjectSourceFile, fileSystem);
}

export function projectCompilerOptions(): ts.CompilerOptions {
    return {...ts.convertCompilerOptionsFromJson(PROJECT_COMPILER_SETTINGS, SETTINGS_BASE_PATH).options, types: []};
}

function resolvesEngine(projectFolder: string, options: ts.CompilerOptions, fileSystem: ToolchainFileSystem): boolean {
    const probe = join(projectFolder, RESOLUTION_PROBE_FILE);
    return ts.resolveModuleName(ENGINE_IMPORT_PREFIX + ENGINE_ROOT_ENTRY_POINT, probe, options, compilerHostOf(fileSystem)).resolvedModule !== undefined;
}

export function projectResolvesEngine(projectFolder: string): boolean {
    return resolvesEngine(resolve(projectFolder), projectCompilerOptions(), DISK_FILE_SYSTEM);
}

function foreignEngineRoot(program: ts.Program, projectFolder: string, engineDirectory: string): string | undefined {
    for (const sourceFile of program.getSourceFiles()) {
        const fileName = toPosix(resolve(sourceFile.fileName));
        const segmentAt = fileName.lastIndexOf(ENGINE_SOURCE_SEGMENT);
        const isForeign = segmentAt >= 0 && !isInside(projectFolder, fileName) && !isInside(engineDirectory, fileName);
        if (isForeign) return fileName.slice(0, segmentAt);
    }
    return undefined;
}

function manifestOf(projectFolder: string, fileSystem: ToolchainFileSystem): ProjectManifest | undefined {
    return hasProjectManifest(projectFolder, fileSystem) ? readProjectManifest(projectFolder, fileSystem) : undefined;
}

function isOptionalParameter(checker: ts.TypeChecker, parameter: ts.Symbol): boolean {
    const declaration = parameter.valueDeclaration;
    if (declaration === undefined || !ts.isParameter(declaration)) return false;
    return declaration.dotDotDotToken !== undefined || checker.isOptionalParameter(declaration);
}

export function classConstructsWithoutArguments(checker: ts.TypeChecker, classSymbol: ts.Symbol): boolean {
    const constructors = checker.getSignaturesOfType(checker.getTypeOfSymbol(classSymbol), ts.SignatureKind.Construct);
    return constructors.some(signature => signature.getParameters().every(parameter => isOptionalParameter(checker, parameter)));
}

export class ProjectSources {
    private readonly engineDirectory: string;
    private readonly backendsDirectory: string;
    private readonly sourceFiles: string[];
    private readonly generatedSources: ProgramOverlay;
    private builtProgram: ts.Program | undefined;
    private builtChecker: ts.TypeChecker | undefined;
    private readManifest: ProjectManifest | undefined;
    private manifestWasRead = false;
    private readHostedProjects: readonly HostedProjectSources[] | undefined;

    private constructor(
        public readonly folder: string,
        public readonly repoRoot: string,
        discoveredFiles: readonly string[],
        private readonly programHost: ProjectProgramHost,
        private readonly reach: ProjectReach,
    ) {
        this.sourceFiles = [...discoveredFiles];
        this.generatedSources = new ProgramOverlay(programHost.fileSystem.isCaseSensitive);
        this.engineDirectory = join(repoRoot, ...ENGINE_SOURCE_PATH);
        this.backendsDirectory = join(repoRoot, ...BACKENDS_SOURCE_PATH);
    }

    public static read(projectFolder: string, repoRoot: string, programHost: ProjectProgramHost = ONE_SHOT_PROGRAM_HOST): ProjectSources {
        const folder = resolve(projectFolder);
        const root = resolve(repoRoot);
        const reach = new ProjectReach(folder, root, programHost.fileSystem);
        reach.refuseLinksLeadingOut();
        const files = discoverProjectFiles(folder, programHost.fileSystem);
        const options = projectCompilerOptions();
        if (!resolvesEngine(folder, options, programHost.fileSystem)) {
            throw new CliError(`${displayPath(folder)} does not resolve ${ENGINE_IMPORT_PREFIX}${ENGINE_ROOT_ENTRY_POINT}; `
                + `run jsengine link --project ${displayPath(folder)} to add this checkout's engine packages to its package.json and install them`);
        }
        return new ProjectSources(folder, root, files, programHost, reach);
    }

    public get fileSystem(): ToolchainFileSystem {
        return this.programHost.fileSystem;
    }

    public get files(): readonly string[] {
        return this.sourceFiles;
    }

    public get program(): ts.Program {
        return this.builtProgram ?? this.buildProgram();
    }

    public get checker(): ts.TypeChecker {
        this.builtChecker ??= this.program.getTypeChecker();
        return this.builtChecker;
    }

    public includeGeneratedSource(generated: GeneratedSource): void {
        if (this.builtProgram !== undefined) throw new Error(`${generated.file} can join the project's program only before the program is built`);
        const file = join(this.folder, generated.file);
        this.sourceFiles.push(file);
        this.generatedSources.add(file, generated.source);
    }

    public snapshot(): ProjectSources {
        const copy = new ProjectSources(this.folder, this.repoRoot, this.sourceFiles, this.programHost, this.reach);
        copy.generatedSources.addAll(this.generatedSources);
        return copy;
    }

    private buildProgram(): ts.Program {
        const program = this.programHost.createProgram(this.sourceFiles, projectCompilerOptions(), this.generatedSources);
        const otherEngine = foreignEngineRoot(program, this.folder, this.engineDirectory);
        if (otherEngine !== undefined) {
            throw new CliError(`${displayPath(this.folder)} imports the engine of ${displayPath(otherEngine)}, but this jsengine runs from ${displayPath(this.repoRoot)}; `
                + `run that checkout's jsengine, or jsengine link --project ${displayPath(this.folder)} to use this one`);
        }
        const outside = program.getSourceFiles().map(file => resolve(file.fileName)).filter(file => !this.reach.holds(file));
        if (outside.length > 0) throw new CliError(`${displayPath(this.folder)} uses files that are not its own:`, outside.map(file => this.reach.refusalOf(file)));
        this.builtProgram = program;
        return program;
    }

    public extractFromFile<T>(file: string, extraction: CacheableFileExtraction<T>): T {
        return this.programHost.extractFromFile(this, file, extraction);
    }

    public get manifest(): ProjectManifest | undefined {
        if (!this.manifestWasRead) {
            this.readManifest = manifestOf(this.folder, this.fileSystem);
            this.manifestWasRead = true;
        }
        return this.readManifest;
    }

    public get hostedProjects(): readonly HostedProjectSources[] {
        this.readHostedProjects ??= (this.manifest?.projects ?? NO_HOSTED_PROJECTS).map(path => this.hostedProjectAt(path));
        return this.readHostedProjects;
    }

    private hostedProjectAt(path: string): HostedProjectSources {
        const folder = join(this.folder, path);
        const sources = ProjectSources.read(folder, this.repoRoot, this.programHost.forHostedProject?.(folder) ?? this.programHost);
        const listed = sources.manifest?.projects ?? NO_HOSTED_PROJECTS;
        if (listed.length > 0) throw new CliError(`${displayPath(folder)} lists "${PROJECTS_MANIFEST_KEY}" of its own, but ${displayPath(this.folder)} already hosts it; a hosted project cannot host others`);
        return {path, sources};
    }

    public relativeFile(fileName: string): string {
        return toPosix(relative(this.folder, fileName));
    }

    public importSpecifier(generatedFile: string, target: string): string {
        const sourceDirectory = join(this.repoRoot, ...SOURCE_PATH);
        const isEngineModule = isInside(sourceDirectory, target) && !isInside(this.folder, target);
        if (isEngineModule) {
            const entryPoint = toPosix(relative(sourceDirectory, target));
            if (!isPublicEntryPoint(entryPoint)) throw new Error(`generated code imports the engine only through its entry points, and src/${entryPoint} is not one`);
            return ENGINE_IMPORT_PREFIX + entryPoint;
        }
        const path = toPosix(relative(dirname(join(this.folder, generatedFile)), target));
        return path.startsWith(PARENT_IMPORT_PREFIX) ? path : RELATIVE_IMPORT_PREFIX + path;
    }

    public entryPointModule(entryPoint: string): string {
        if (!isPublicEntryPoint(entryPoint)) throw new Error(`${entryPoint} is not an engine entry point`);
        return join(this.repoRoot, ...SOURCE_PATH, ...entryPointSegments(entryPoint));
    }

    public projectModule(path: string): string {
        return join(this.folder, path.replace(SOURCE_EXTENSION_PATTERN, ""));
    }

    public resolveAlias(symbol: ts.Symbol): ts.Symbol {
        return (symbol.flags & ts.SymbolFlags.Alias) !== 0 ? this.checker.getAliasedSymbol(symbol) : symbol;
    }

    public isEngineSymbol(symbol: ts.Symbol): boolean {
        return (symbol.declarations ?? []).some(declaration => isInside(this.engineDirectory, declaration.getSourceFile().fileName));
    }

    public isEngineOrBackendSymbol(symbol: ts.Symbol): boolean {
        return (symbol.declarations ?? []).some(declaration => {
            const fileName = declaration.getSourceFile().fileName;
            return isInside(this.engineDirectory, fileName) || isInside(this.backendsDirectory, fileName);
        });
    }

    public isEngineClass(symbol: ts.Symbol, name: string): boolean {
        return symbol.name === name && (symbol.flags & ts.SymbolFlags.Class) !== 0 && this.isEngineSymbol(symbol);
    }

    public baseClassOf(symbol: ts.Symbol): ts.Symbol | undefined {
        const declared = this.checker.getDeclaredTypeOfSymbol(symbol);
        if (!declared.isClassOrInterface()) return undefined;
        const base = this.checker.getBaseTypes(declared)[0]?.symbol;
        return base !== undefined && (base.flags & ts.SymbolFlags.Class) !== 0 ? base : undefined;
    }

    public classChain(symbol: ts.Symbol): ts.Symbol[] {
        const chain: ts.Symbol[] = [];
        for (let current: ts.Symbol | undefined = symbol; current !== undefined && !chain.includes(current); current = this.baseClassOf(current)) {
            chain.push(current);
        }
        return chain;
    }

    public constructsWithoutArguments(classSymbol: ts.Symbol): boolean {
        return classConstructsWithoutArguments(this.checker, classSymbol);
    }

    public exportedClassesIn(file: string): ExportedClass[] {
        const sourceFile = this.program.getSourceFile(file);
        const moduleSymbol = sourceFile && this.checker.getSymbolAtLocation(sourceFile);
        if (sourceFile === undefined || moduleSymbol === undefined) return [];
        const found: ExportedClass[] = [];
        for (const exported of this.checker.getExportsOfModule(moduleSymbol)) {
            const symbol = this.resolveAlias(exported);
            const declaration = symbol.declarations?.find(ts.isClassDeclaration);
            if (declaration === undefined || declaration.getSourceFile() !== sourceFile) continue;
            found.push({
                symbol,
                declaration,
                className: declaration.name?.text ?? exported.name,
                reference: {fileName: sourceFile.fileName, exportName: exported.name},
                relativeFile: this.relativeFile(sourceFile.fileName),
                isDefaultExport: exported.name === DEFAULT_EXPORT_NAME,
                isAbstract: (ts.getCombinedModifierFlags(declaration) & ts.ModifierFlags.Abstract) !== 0,
            });
        }
        return found;
    }
}

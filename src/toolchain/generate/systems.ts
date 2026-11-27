import {PROJECT_MANIFEST_FILE, SYSTEMS_MANIFEST_KEY} from "../../engine/project/projectManifest";
import {isRenderBackendKind, RENDER_BACKEND_KINDS} from "../../engine/rendering/renderBackend";
import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import {
    BACKEND_FOLDER,
    GENERATED_SYSTEMS_EXPORT,
    GENERATED_SYSTEMS_FILE,
    generatedBackendPassesExport,
    generatedBackendSystemsExport,
    generatedBackendSystemsFile,
} from "../projectLayout";
import type {CatalogPassList, CatalogSystemList, SourceExport} from "./engineCatalog";
import {generatedFileHeader} from "./generatedHeader";
import type {GeneratedSource, GeneratorOutput, ProjectGenerator} from "./generatedHeader";
import {ImportTable} from "./generatedImports";
import {compareText, ProjectSources, SOURCE_EXTENSION_PATTERN} from "./projectSources";
import type {ExportedClass, ExportReference} from "./projectSources";
import {projectReachabilityOf} from "./schemas";

export const SYSTEMS_GENERATOR_NAME = "systems";
export const SYSTEMS_GENERATOR_VERSION = 3;
export const SYSTEMS_GENERATED_HEADER = generatedFileHeader(SYSTEMS_GENERATOR_NAME, SYSTEMS_GENERATOR_VERSION);
export const UNMATCHED_SYSTEM_EXCLUDE_WARNING = "matches no system";
export const SYSTEM_CONSTRUCTOR_ARGUMENTS_WARNING = "takes constructor arguments, so the system list cannot create it";
export const OUTSIDE_BACKEND_FOLDERS_WARNING = "is outside the render backend folders, so its systems are left out";

const LINE_BREAK = "\r\n";
const INDENT = "    ";
const PATH_SEPARATOR = "/";
const ENGINE_CORE_ENTRY_POINT = "engine/core";
const ENGINE_SYSTEM_CLASS = "System";
const SYSTEM_TYPE = "System";
const SYSTEM_CTOR_TYPE = "SystemCtor";
const RENDER_PASS_CTOR_TYPE = "RenderPassCtor";
const ENGINE_RENDERING_ENTRY_POINT = "engine/rendering";
const SPREAD = "...";
const NO_EXCLUDED_NAMES: readonly string[] = [];
const NO_ENGINE_SYSTEM_LISTS: readonly CatalogSystemList[] = [];
const BACKEND_KIND_SEGMENT = 1;
const FIRST_FILE_IN_KIND_FOLDER_SEGMENTS = 3;

export interface GenerateProjectSystemsOptions {
    readonly repoRoot: string;
    readonly exclude?: readonly string[];
}

interface DiscoveredSystem {
    readonly exported: ExportedClass;
    readonly backend: RenderBackendKind | undefined;
}

interface PassList {
    readonly exportName: string;
    readonly lists: readonly CatalogPassList[];
}

interface SystemList {
    readonly file: string;
    readonly exportName: string;
    readonly engineSystemLists: readonly CatalogSystemList[];
    readonly systems: readonly DiscoveredSystem[];
    readonly passes?: PassList;
}

function bySourceOrder(a: DiscoveredSystem, b: DiscoveredSystem): number {
    return compareText(a.exported.relativeFile, b.exported.relativeFile) || compareText(a.exported.className, b.exported.className);
}

class SystemsGenerator {
    private readonly warnings: string[] = [];
    private readonly reportedBackendPlaces = new Set<string>();

    public constructor(private readonly sources: ProjectSources) {
    }

    public generate(exclude: readonly string[]): GeneratorOutput {
        const discovered = this.sources.files.flatMap(file => this.systemsIn(file));
        const excluded = new Set(exclude);
        const kept = discovered.filter(system => !excluded.has(system.exported.className)).sort(bySourceOrder);
        for (const name of exclude) {
            if (!discovered.some(system => system.exported.className === name)) {
                this.warnings.push(`${SYSTEMS_MANIFEST_KEY}.exclude: "${name}" ${UNMATCHED_SYSTEM_EXCLUDE_WARNING}; remove it from ${PROJECT_MANIFEST_FILE}`);
            }
        }
        const reachability = projectReachabilityOf(this.sources);
        const lists: SystemList[] = [
            {
                file: GENERATED_SYSTEMS_FILE,
                exportName: GENERATED_SYSTEMS_EXPORT,
                engineSystemLists: reachability.engineSystemLists,
                systems: kept.filter(system => system.backend === undefined),
            },
            ...RENDER_BACKEND_KINDS.map(kind => ({
                file: generatedBackendSystemsFile(kind),
                exportName: generatedBackendSystemsExport(kind),
                engineSystemLists: NO_ENGINE_SYSTEM_LISTS,
                systems: kept.filter(system => system.backend === kind),
                passes: {exportName: generatedBackendPassesExport(kind), lists: reachability.passLists(kind)},
            })),
        ];
        return {sources: lists.map(list => this.render(list)), warnings: this.warnings};
    }

    private systemsIn(file: string): DiscoveredSystem[] {
        const relativeFile = this.sources.relativeFile(file);
        const segments = relativeFile.split(PATH_SEPARATOR);
        const isBackendCode = segments[0] === BACKEND_FOLDER;
        const backendFolder = segments[BACKEND_KIND_SEGMENT];
        const backend = isBackendCode && segments.length >= FIRST_FILE_IN_KIND_FOLDER_SEGMENTS && isRenderBackendKind(backendFolder) ? backendFolder : undefined;
        const found: DiscoveredSystem[] = [];
        for (const exported of this.sources.exportedClassesIn(file)) {
            if (exported.isAbstract || !this.isSystem(exported)) continue;
            if (isBackendCode && backend === undefined) {
                this.reportOutsideBackendFolders(segments, relativeFile);
                continue;
            }
            if (exported.isDefaultExport) {
                this.warnings.push(`${exported.className}: default-exported systems are skipped; export it by name (${relativeFile})`);
                continue;
            }
            if (!this.sources.constructsWithoutArguments(exported.symbol)) {
                this.warnings.push(`${exported.className} ${SYSTEM_CONSTRUCTOR_ARGUMENTS_WARNING}; give it a constructor without parameters (${relativeFile})`);
                continue;
            }
            found.push({exported, backend});
        }
        return found;
    }

    private isSystem(exported: ExportedClass): boolean {
        return this.sources.classChain(exported.symbol).slice(1).some(ancestor => this.sources.isEngineClass(ancestor, ENGINE_SYSTEM_CLASS));
    }

    private reportOutsideBackendFolders(segments: readonly string[], relativeFile: string): void {
        const isInFolder = segments.length >= FIRST_FILE_IN_KIND_FOLDER_SEGMENTS;
        const place = isInFolder ? `${BACKEND_FOLDER}/${segments[BACKEND_KIND_SEGMENT]}/` : relativeFile;
        if (this.reportedBackendPlaces.has(place)) return;
        this.reportedBackendPlaces.add(place);
        const folders = RENDER_BACKEND_KINDS.map(kind => `${BACKEND_FOLDER}/${kind}/`).join(", ");
        this.warnings.push(`${place} ${OUTSIDE_BACKEND_FOLDERS_WARNING}; put backend code in ${folders}`);
    }

    private render(list: SystemList): GeneratedSource {
        const specifierOf = (target: string) => this.sources.importSpecifier(list.file, target);
        const reserved = [SYSTEM_TYPE, SYSTEM_CTOR_TYPE, RENDER_PASS_CTOR_TYPE, list.exportName, ...(list.passes === undefined ? [] : [list.passes.exportName])];
        const imports = new ImportTable(reference => specifierOf(reference.fileName.replace(SOURCE_EXTENSION_PATTERN, "")), reserved);
        for (const system of list.systems) imports.add(system.exported.reference);
        const engineListReferences = list.engineSystemLists.map(engineList => this.engineReference(engineList.source));
        for (const reference of engineListReferences) imports.add(reference);
        const passReferences = (list.passes?.lists ?? []).map(pass => this.engineReference(pass.source));
        for (const reference of passReferences) imports.add(reference);
        const engineCore = specifierOf(this.sources.entryPointModule(ENGINE_CORE_ENTRY_POINT));
        const systemEntries = [
            ...engineListReferences.map(reference => SPREAD + imports.localName(reference)),
            ...list.systems.map(system => imports.localName(system.exported.reference)),
        ];
        const typeImports = [`import type {${SYSTEM_TYPE}, ${SYSTEM_CTOR_TYPE}} from ${JSON.stringify(engineCore)};`];
        const declarations = [...listDeclaration(`export const ${list.exportName}: readonly ${SYSTEM_CTOR_TYPE}<${SYSTEM_TYPE}>[] = [`, systemEntries)];
        if (list.passes !== undefined) {
            const renderPasses = specifierOf(this.sources.entryPointModule(ENGINE_RENDERING_ENTRY_POINT));
            typeImports.push(`import type {${RENDER_PASS_CTOR_TYPE}} from ${JSON.stringify(renderPasses)};`);
            const passEntries = passReferences.map(reference => SPREAD + imports.localName(reference));
            declarations.push("", ...listDeclaration(`export const ${list.passes.exportName}: readonly ${RENDER_PASS_CTOR_TYPE}[] = [`, passEntries));
        }
        const lines = [SYSTEMS_GENERATED_HEADER, ...typeImports, ...imports.importLines(), "", ...declarations];
        return {file: list.file, source: lines.join(LINE_BREAK) + LINE_BREAK};
    }

    private engineReference(source: SourceExport): ExportReference {
        return {fileName: this.sources.entryPointModule(source.entryPoint), exportName: source.name};
    }
}

function listDeclaration(declaration: string, entries: readonly string[]): string[] {
    return entries.length === 0 ? [`${declaration}];`] : [declaration, ...entries.map(entry => `${INDENT}${entry},`), "];"];
}

function systemsOf(sources: ProjectSources, exclude: readonly string[]): GeneratorOutput {
    return new SystemsGenerator(sources).generate(exclude);
}

export function generateProjectSystems(projectFolder: string, options: GenerateProjectSystemsOptions): GeneratorOutput {
    return systemsOf(ProjectSources.read(projectFolder, options.repoRoot), options.exclude ?? NO_EXCLUDED_NAMES);
}

export const SYSTEMS_GENERATOR: ProjectGenerator = {
    name: SYSTEMS_GENERATOR_NAME,
    version: SYSTEMS_GENERATOR_VERSION,
    files: [GENERATED_SYSTEMS_FILE, ...RENDER_BACKEND_KINDS.map(generatedBackendSystemsFile)],
    generate: sources => systemsOf(sources, sources.manifest?.systems?.exclude ?? NO_EXCLUDED_NAMES),
};

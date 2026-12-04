import {EXCLUDE_LIST_KEY, INCLUDE_LIST_KEY, PROJECT_MANIFEST_FILE, SYSTEMS_MANIFEST_KEY} from "../../engine/project/projectManifest";
import type {SystemListSettings} from "../../engine/project/projectManifest";
import {isRenderBackendKind, RENDER_BACKEND_KINDS} from "../../engine/rendering/renderBackend";
import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import {CliError} from "../cliArguments";
import {
    BACKEND_FOLDER,
    GENERATED_PROJECT_SYSTEMS_EXPORT,
    GENERATED_SYSTEMS_EXPORT,
    GENERATED_SYSTEMS_FILE,
    generatedBackendPassesExport,
    generatedBackendSystemsExport,
    generatedBackendSystemsFile,
} from "../projectLayout";
import {closeMatches} from "./closeMatches";
import {ENGINE_SYSTEM_CLASSES, engineSystemListsContaining} from "./engineCatalog";
import type {CatalogPassList, CatalogSystemList, SourceExport} from "./engineCatalog";
import {generatedFileHeader} from "./generatedHeader";
import type {GeneratedSource, GeneratorOutput, ProjectGenerator} from "./generatedHeader";
import {ImportTable} from "./generatedImports";
import {compareText, ProjectSources, SOURCE_EXTENSION_PATTERN} from "./projectSources";
import type {ExportedClass, ExportReference} from "./projectSources";
import {projectReachabilityOf} from "./schemas";

export const SYSTEMS_GENERATOR_NAME = "systems";
export const SYSTEMS_GENERATOR_VERSION = 5;
export const SYSTEMS_GENERATED_HEADER = generatedFileHeader(SYSTEMS_GENERATOR_NAME, SYSTEMS_GENERATOR_VERSION);
export const UNMATCHED_SYSTEM_EXCLUDE_WARNING = "matches no system";
export const SYSTEM_CONSTRUCTOR_ARGUMENTS_WARNING = "takes constructor arguments, so the system list cannot create it";
export const OUTSIDE_BACKEND_FOLDERS_WARNING = "is outside the render backend folders, so its systems are left out";
export const REDUNDANT_SYSTEM_INCLUDE_WARNING = "is redundant";
export const EMPTY_SYSTEM_SUBCLASS_WARNING = "is an empty subclass of";
export const UNKNOWN_SYSTEM_INCLUDE_ERROR = "is not an exported, non-abstract engine system";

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
const NO_LISTED_NAMES: readonly string[] = [];
const NO_ENGINE_SYSTEM_LISTS: readonly CatalogSystemList[] = [];
const NO_ENGINE_SYSTEMS: readonly SourceExport[] = [];
const NO_SYSTEM_LIST_SETTINGS: SystemListSettings = {include: NO_LISTED_NAMES, exclude: NO_LISTED_NAMES};
const BACKEND_KIND_SEGMENT = 1;
const FIRST_FILE_IN_KIND_FOLDER_SEGMENTS = 3;
const SINGLE_COMPONENT = 1;

export interface GenerateProjectSystemsOptions {
    readonly repoRoot: string;
    readonly include?: readonly string[];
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
    readonly engineSystems: readonly SourceExport[];
    readonly systems: readonly DiscoveredSystem[];
    readonly projectSystemsExportName?: string;
    readonly passes?: PassList;
}

function bySourceOrder(a: DiscoveredSystem, b: DiscoveredSystem): number {
    return compareText(a.exported.relativeFile, b.exported.relativeFile) || compareText(a.exported.className, b.exported.className);
}

function componentsBringing(lists: readonly CatalogSystemList[]): string[] {
    return [...new Set(lists.flatMap(list => list.broughtBy))];
}

function unknownIncludeProblem(name: string): string {
    const matches = closeMatches(name, ENGINE_SYSTEM_CLASSES.keys());
    const hint = matches.length === 0 ? "no engine system has a close name" : `close matches: ${matches.join(", ")}`;
    return `${SYSTEMS_MANIFEST_KEY}.${INCLUDE_LIST_KEY}: "${name}" ${UNKNOWN_SYSTEM_INCLUDE_ERROR}; ${hint}`;
}

class SystemsGenerator {
    private readonly warnings: string[] = [];
    private readonly reportedBackendPlaces = new Set<string>();

    public constructor(private readonly sources: ProjectSources) {
    }

    public generate(settings: SystemListSettings): GeneratorOutput {
        const discovered = this.sources.files.flatMap(file => this.systemsIn(file));
        const excluded = new Set(settings.exclude);
        const kept = discovered.filter(system => !excluded.has(system.exported.className)).sort(bySourceOrder);
        for (const name of settings.exclude) {
            if (!discovered.some(system => system.exported.className === name)) {
                this.warnings.push(`${SYSTEMS_MANIFEST_KEY}.${EXCLUDE_LIST_KEY}: "${name}" ${UNMATCHED_SYSTEM_EXCLUDE_WARNING}; remove it from ${PROJECT_MANIFEST_FILE}`);
            }
        }
        const reachability = projectReachabilityOf(this.sources);
        const lists: SystemList[] = [
            {
                file: GENERATED_SYSTEMS_FILE,
                exportName: GENERATED_SYSTEMS_EXPORT,
                engineSystemLists: reachability.engineSystemLists,
                engineSystems: this.includedEngineSystems(settings.include, reachability.engineSystemLists),
                systems: kept.filter(system => system.backend === undefined),
                projectSystemsExportName: GENERATED_PROJECT_SYSTEMS_EXPORT,
            },
            ...RENDER_BACKEND_KINDS.map(kind => ({
                file: generatedBackendSystemsFile(kind),
                exportName: generatedBackendSystemsExport(kind),
                engineSystemLists: NO_ENGINE_SYSTEM_LISTS,
                engineSystems: NO_ENGINE_SYSTEMS,
                systems: kept.filter(system => system.backend === kind),
                passes: {exportName: generatedBackendPassesExport(kind), lists: reachability.passLists(kind)},
            })),
        ];
        return {sources: lists.map(list => this.render(list)), warnings: this.warnings};
    }

    private includedEngineSystems(include: readonly string[], reachedLists: readonly CatalogSystemList[]): SourceExport[] {
        const included: SourceExport[] = [];
        const unknown: string[] = [];
        for (const name of [...new Set(include)].sort(compareText)) {
            const source = ENGINE_SYSTEM_CLASSES.get(name);
            const bringing = engineSystemListsContaining(name).filter(list => reachedLists.includes(list));
            if (source === undefined) {
                unknown.push(name);
            } else if (bringing.length === 0) {
                included.push(source);
            } else {
                const listNames = bringing.map(list => list.source.name).join(", ");
                this.warnings.push(`${SYSTEMS_MANIFEST_KEY}.${INCLUDE_LIST_KEY}: "${name}" ${REDUNDANT_SYSTEM_INCLUDE_WARNING}: the project already gets it with ${listNames} `
                    + `(brought by ${componentsBringing(bringing).join(", ")}); remove it from ${PROJECT_MANIFEST_FILE}`);
            }
        }
        if (unknown.length > 0) {
            throw new CliError(`${PROJECT_MANIFEST_FILE} names unknown engine systems under ${SYSTEMS_MANIFEST_KEY}.${INCLUDE_LIST_KEY}`, unknown.map(unknownIncludeProblem));
        }
        return included;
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
            this.reportEmptyEngineSubclass(exported);
            found.push({exported, backend});
        }
        return found;
    }

    private reportEmptyEngineSubclass(exported: ExportedClass): void {
        if (exported.declaration.members.length > 0) return;
        const base = this.sources.baseClassOf(exported.symbol);
        if (base === undefined || !this.sources.isEngineSymbol(base) || !ENGINE_SYSTEM_CLASSES.has(base.name)) return;
        const components = componentsBringing(engineSystemListsContaining(base.name));
        const subclass = `${exported.className} ${EMPTY_SYSTEM_SUBCLASS_WARNING} ${base.name}`;
        if (components.length === 0) {
            this.warnings.push(`${subclass}; add "${base.name}" to ${SYSTEMS_MANIFEST_KEY}.${INCLUDE_LIST_KEY} in ${PROJECT_MANIFEST_FILE} and delete it (${exported.relativeFile})`);
            return;
        }
        const componentWord = components.length === SINGLE_COMPONENT ? "its component" : "any of its components";
        this.warnings.push(`${subclass}, which arrives with ${componentWord} (${components.join(", ")}); delete it (${exported.relativeFile})`);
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
        const projectExport = list.projectSystemsExportName;
        const reserved = [
            SYSTEM_TYPE,
            SYSTEM_CTOR_TYPE,
            RENDER_PASS_CTOR_TYPE,
            list.exportName,
            ...(projectExport === undefined ? [] : [projectExport]),
            ...(list.passes === undefined ? [] : [list.passes.exportName]),
        ];
        const imports = new ImportTable(reference => specifierOf(reference.fileName.replace(SOURCE_EXTENSION_PATTERN, "")), reserved);
        for (const system of list.systems) imports.add(system.exported.reference);
        const engineListReferences = list.engineSystemLists.map(engineList => this.engineReference(engineList.source));
        for (const reference of engineListReferences) imports.add(reference);
        const engineSystemReferences = list.engineSystems.map(source => this.engineReference(source));
        for (const reference of engineSystemReferences) imports.add(reference);
        const passReferences = (list.passes?.lists ?? []).map(pass => this.engineReference(pass.source));
        for (const reference of passReferences) imports.add(reference);
        const engineCore = specifierOf(this.sources.entryPointModule(ENGINE_CORE_ENTRY_POINT));
        const ownEntries = list.systems.map(system => imports.localName(system.exported.reference));
        const systemEntries = [
            ...engineListReferences.map(reference => SPREAD + imports.localName(reference)),
            ...engineSystemReferences.map(reference => imports.localName(reference)),
            ...(projectExport === undefined ? ownEntries : [SPREAD + projectExport]),
        ];
        const typeImports = [`import type {${SYSTEM_TYPE}, ${SYSTEM_CTOR_TYPE}} from ${JSON.stringify(engineCore)};`];
        const declarations = [
            ...(projectExport === undefined ? [] : [...listDeclaration(systemListDeclaration(projectExport), ownEntries), ""]),
            ...listDeclaration(systemListDeclaration(list.exportName), systemEntries),
        ];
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

function systemListDeclaration(exportName: string): string {
    return `export const ${exportName}: readonly ${SYSTEM_CTOR_TYPE}<${SYSTEM_TYPE}>[] = [`;
}

function listDeclaration(declaration: string, entries: readonly string[]): string[] {
    return entries.length === 0 ? [`${declaration}];`] : [declaration, ...entries.map(entry => `${INDENT}${entry},`), "];"];
}

function systemsOf(sources: ProjectSources, settings: SystemListSettings): GeneratorOutput {
    return new SystemsGenerator(sources).generate(settings);
}

export function generateProjectSystems(projectFolder: string, options: GenerateProjectSystemsOptions): GeneratorOutput {
    return systemsOf(ProjectSources.read(projectFolder, options.repoRoot), {include: options.include ?? NO_LISTED_NAMES, exclude: options.exclude ?? NO_LISTED_NAMES});
}

export const SYSTEMS_GENERATOR: ProjectGenerator = {
    name: SYSTEMS_GENERATOR_NAME,
    version: SYSTEMS_GENERATOR_VERSION,
    files: [GENERATED_SYSTEMS_FILE, ...RENDER_BACKEND_KINDS.map(generatedBackendSystemsFile)],
    generate: sources => systemsOf(sources, sources.manifest?.systems ?? NO_SYSTEM_LIST_SETTINGS),
};

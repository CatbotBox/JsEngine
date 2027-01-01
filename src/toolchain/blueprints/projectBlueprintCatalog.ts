import {join} from "path";
import {BLUEPRINT_PIN_SEPARATOR} from "../../engine/blueprints/blueprintDocument";
import type {BlueprintDocument} from "../../engine/blueprints/blueprintDocument";
import {projectActionNames} from "../generate/inputActions";
import {SOURCE_EXTENSION_PATTERN} from "../generate/projectSources";
import type {ExportReference, ProjectSources} from "../generate/projectSources";
import {projectSchemaAnalysis} from "../generate/schemas";
import {blueprintAssetPaths, blueprintFilePathsUnder, scenePaths} from "./blueprintAssets";
import {blueprintFieldsOf, variableFieldOf} from "./blueprintCatalog";
import type {BlueprintCatalog, BlueprintCatalogField, BlueprintCatalogSystem, BlueprintCatalogType, BlueprintImport} from "./blueprintCatalog";
import {declaredCustomEvents} from "./blueprintCustomEvents";
import {graphModuleNames} from "./blueprintGraphBodies";
import {STARTED_TAG_SUFFIX, SYSTEM_SUFFIX} from "./blueprintModule";
import {BLUEPRINT_NODES} from "./blueprintNodes";
import {EXEC_THEN} from "./blueprintPins";
import {graphSystemGroupOf} from "./blueprintPrediction";
import {prefabRootComponentsUnder} from "./blueprintPrefabRoots";
import {engineBlueprintSystems, engineBlueprintTypes} from "./engineBlueprintCatalog";
import {projectFunctions} from "./projectFunctions";
import {ENGINE_SYSTEM_CLASS, systemGroupOrUnknown} from "./projectSystemGroups";
import {BEGIN_NODE} from "./nodes/events";

export interface BlueprintGraphFile {
    readonly path: string;
    readonly file: string;
    readonly document: BlueprintDocument;
}

const FIRST_ANCESTOR = 1;
const NO_FIELDS: ReadonlyMap<string, BlueprintCatalogField> = new Map<string, BlueprintCatalogField>();

function moduleOf(sources: ProjectSources, importingFile: string, fileName: string): string {
    return sources.importSpecifier(importingFile, fileName.replace(SOURCE_EXTENSION_PATTERN, ""));
}

function projectImport(sources: ProjectSources, importingFile: string, reference: ExportReference): BlueprintImport {
    return {module: moduleOf(sources, importingFile, reference.fileName), name: reference.exportName};
}

function eventTypesLinked(document: BlueprintDocument): Set<string> {
    const linked = new Set(document.links.map(([from]) => from));
    return new Set(document.nodes
        .filter(node => BLUEPRINT_NODES.get(node.type)?.kind === "event" && linked.has(`${node.id}${BLUEPRINT_PIN_SEPARATOR}${EXEC_THEN}`))
        .map(node => node.type));
}

function projectTypes(snapshot: ProjectSources, importingFile: string): BlueprintCatalogType[] {
    return projectSchemaAnalysis(snapshot).schemas.map(({schemaClass, fields}): BlueprintCatalogType => {
        const type: BlueprintCatalogType = {
            name: schemaClass.className,
            role: schemaClass.role,
            source: projectImport(snapshot, importingFile, schemaClass.reference),
            fields: schemaClass.hasOwnSchema ? undefined : blueprintFieldsOf(fields),
        };
        return snapshot.constructsWithoutArguments(schemaClass.symbol) ? type : {...type, needsConstructorArguments: true};
    });
}

function projectSystems(snapshot: ProjectSources, importingFile: string): [string, BlueprintCatalogSystem][] {
    return snapshot.files.flatMap(file => snapshot.exportedClassesIn(file))
        .filter(exported => !exported.isAbstract && !exported.isDefaultExport)
        .flatMap((exported): [string, BlueprintCatalogSystem][] => {
            const chain = snapshot.classChain(exported.symbol);
            if (!chain.slice(FIRST_ANCESTOR).some(ancestor => snapshot.isEngineClass(ancestor, ENGINE_SYSTEM_CLASS))) return [];
            const system: BlueprintCatalogSystem = {source: projectImport(snapshot, importingFile, exported.reference), groupOrUnknown: systemGroupOrUnknown(snapshot, chain)};
            return [[exported.className, system]];
        });
}

function graphModule(sources: ProjectSources, importingFile: string, graph: BlueprintGraphFile): string {
    return moduleOf(sources, importingFile, join(sources.folder, graph.file));
}

function graphTypes(sources: ProjectSources, importingFile: string, graph: BlueprintGraphFile): BlueprintCatalogType[] {
    const {component, variables, nodes} = graph.document;
    const module = graphModule(sources, importingFile, graph);
    const fields = new Map(variables.map(variable => [variable.name, variableFieldOf(variable)]));
    const events = declaredCustomEvents(nodes, graphModuleNames(graph.document));
    const type: BlueprintCatalogType = {name: component.name, role: "component", source: {module, name: component.name}, fields, blueprintPath: graph.path, events};
    if (!eventTypesLinked(graph.document).has(BEGIN_NODE.type)) return [type];
    const tagName = `${component.name}${STARTED_TAG_SUFFIX}`;
    return [type, {name: tagName, role: "component", source: {module, name: tagName}, fields: NO_FIELDS, blueprintPath: graph.path}];
}

function graphSystems(sources: ProjectSources, importingFile: string, graph: BlueprintGraphFile): [string, BlueprintCatalogSystem][] {
    if (eventTypesLinked(graph.document).size === 0) return [];
    const name = `${graph.document.component.name}${SYSTEM_SUFFIX}`;
    return [[name, {source: {module: graphModule(sources, importingFile, graph), name}, groupOrUnknown: graphSystemGroupOf(graph.document.settings).name, blueprintPath: graph.path}]];
}

function firstOfEach<V>(entries: Iterable<readonly [string, V]>): Map<string, V> {
    const map = new Map<string, V>();
    for (const [name, value] of entries) if (!map.has(name)) map.set(name, value);
    return map;
}

export function projectBlueprintCatalog(sources: ProjectSources, graphs: readonly BlueprintGraphFile[]): BlueprintCatalog {
    const [first] = graphs;
    if (first === undefined) throw new Error("a blueprint catalog needs at least one graph to import from");
    return projectBlueprintCatalogImportedInto(first.file, sources, graphs);
}

export function projectBlueprintCatalogImportedInto(importingFile: string, sources: ProjectSources, graphs: readonly BlueprintGraphFile[]): BlueprintCatalog {
    const snapshot = sources.snapshot();
    const types = [...engineBlueprintTypes(), ...projectTypes(snapshot, importingFile), ...graphs.flatMap(graph => graphTypes(sources, importingFile, graph))];
    const systems = [...engineBlueprintSystems(), ...projectSystems(snapshot, importingFile), ...graphs.flatMap(graph => graphSystems(sources, importingFile, graph))];
    const files = blueprintFilePathsUnder(sources.folder, sources.fileSystem);
    return {
        types: firstOfEach(types.map(type => [type.name, type] as const)),
        systems: firstOfEach(systems),
        inputActions: new Set(projectActionNames(sources).names),
        assets: blueprintAssetPaths(files),
        scenes: scenePaths(files),
        functions: new Map(projectFunctions(snapshot, importingFile).map(callable => [callable.key, callable])),
        prefabRootComponents: prefabRootComponentsUnder(sources.folder, sources.fileSystem),
    };
}

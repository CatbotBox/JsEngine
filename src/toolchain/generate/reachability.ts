import {extname} from "path";
import * as ts from "typescript";
import {isProjectDataDocument, KEEP_MANIFEST_KEY, PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {SPLASH_SCREEN_TYPE_NAMES} from "../../engine/project/splashScreenContent";
import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import type {RequiredTypeAlternatives} from "../../engine/rendering/renderPassTypes";
import type {FieldType} from "../../engine/scene/fieldSchema";
import {ALL_CATALOG_SCHEMAS, BACKEND_CATALOG, BACKEND_SCHEMA_CATALOG, ENGINE_CATALOG, ENGINE_CODE_EXPORTS, ENGINE_SYSTEM_LISTS, IMAGE_DECODER_CATALOG} from "./engineCatalog";
import type {CatalogImageDecoder, CatalogPassList, CatalogSchema, CatalogSystemList, DataTypeRule} from "./engineCatalog";
import {listProjectFiles} from "./projectSources";
import {compareText} from "../textOrder";
import type {ProjectSources} from "./projectSources";

export const UNKNOWN_DATA_TYPE_WARNING = "which no engine, backend or project schema provides";
export const UNMATCHED_KEEP_WARNING = "matches no engine, backend or project schema";
export const UNREADABLE_DATA_FILE_WARNING = "could not be read for its type names";

export interface ProjectSchemaSummary {
    readonly typeNames: readonly string[];
    readonly assetKinds: readonly string[];
    readonly mayNameAnyAssetKind: boolean;
}

export interface ProjectReachability {
    readonly engineSchemas: readonly CatalogSchema[];
    readonly engineSystemLists: readonly CatalogSystemList[];
    readonly engineCodeNames: ReadonlySet<string>;
    readonly imageDecoders: readonly CatalogImageDecoder[];
    readonly warnings: readonly string[];

    hostSchemas(kind: RenderBackendKind): readonly CatalogSchema[];

    otherBackendTypeNames(kind: RenderBackendKind): readonly string[];

    passLists(kind: RenderBackendKind): readonly CatalogPassList[];
}

interface NamedType {
    readonly name: string;
    readonly file: string;
}

type JsonObject = {readonly [key: string]: unknown};

const TYPE_ROLES: ReadonlySet<CatalogSchema["role"]> = new Set(["component", "resource"]);
const ASSET_TYPE_NAMES: ReadonlySet<string> = new Set(ALL_CATALOG_SCHEMAS.filter(schema => schema.role === "assetType").map(schema => schema.name));
const RESOURCES_WITH_FIELDS: readonly CatalogSchema[] = ALL_CATALOG_SCHEMAS.filter(schema => schema.resourceFields !== undefined);
const NO_CODE_NAMES: readonly string[] = [];
const NO_DATA_RULES: readonly DataTypeRule[] = [];
const SYSTEM_LISTS_WITH_DATA_RULES: readonly CatalogSystemList[] = ENGINE_SYSTEM_LISTS.filter(list => (list.broughtByData ?? NO_DATA_RULES).length > 0);

function isJsonObject(value: unknown): value is JsonObject {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function keysOf(value: unknown): string[] {
    return isJsonObject(value) ? Object.keys(value) : [];
}

function componentsOfEntitiesIn(document: unknown): unknown[] {
    const entities = isJsonObject(document) && Array.isArray(document.entities) ? document.entities : [];
    return entities.map(entity => isJsonObject(entity) ? entity.components : undefined);
}

function typeNamesInDocument(document: unknown): string[] {
    if (!isJsonObject(document)) return [];
    if (typeof document.type === "string") return [document.type];
    return [...componentsOfEntitiesIn(document).flatMap(keysOf), ...keysOf(document.resources)];
}

function dataTypeFieldsOrUndefined(document: unknown, typeName: string): unknown {
    if (!isJsonObject(document)) return undefined;
    if (typeof document.type === "string") return document.type === typeName ? document.fields : undefined;
    return isJsonObject(document.resources) ? document.resources[typeName] : undefined;
}

function addHeldAssetKinds(type: FieldType, json: unknown, held: Set<string>): void {
    if (json === undefined || json === null) return;
    if (type.kind === "asset") held.add(type.assetType);
    if (type.kind === "list" && Array.isArray(json)) for (const element of json) addHeldAssetKinds(type.element, element, held);
    if (type.kind === "struct" && isJsonObject(json)) for (const field of type.fields) addHeldAssetKinds(field, json[field.key], held);
}

function documentMatchesDataRule(document: unknown, {typeName, matches}: DataTypeRule): boolean {
    const componentFields = componentsOfEntitiesIn(document).map(components => isJsonObject(components) ? components[typeName] : undefined);
    return [dataTypeFieldsOrUndefined(document, typeName), ...componentFields].some(fields => fields !== undefined && matches(fields));
}

function satisfiesAll(names: ReadonlySet<string>, required: readonly RequiredTypeAlternatives[]): boolean {
    return required.every(alternatives => alternatives.some(name => names.has(name)));
}

function uniqueSorted(names: Iterable<string>): string[] {
    return [...new Set(names)].sort(compareText);
}

export function backendTypeNames(): string[] {
    return uniqueSorted(BACKEND_SCHEMA_CATALOG.filter(schema => TYPE_ROLES.has(schema.role)).map(schema => schema.name));
}

const CODE_NAME_FLAGS = ts.SymbolFlags.Class | ts.SymbolFlags.Function;

function engineCodeNamesIn(sources: ProjectSources, file: string): readonly string[] {
    const sourceFile = sources.program.getSourceFile(file);
    if (sourceFile === undefined) return [];
    const names = new Set<string>();
    const visit = (node: ts.Node): void => {
        if (ts.isIdentifier(node)) {
            const symbol = sources.checker.getSymbolAtLocation(node);
            const resolved = symbol === undefined ? undefined : sources.resolveAlias(symbol);
            const isCodeName = resolved !== undefined && (resolved.flags & CODE_NAME_FLAGS) !== 0;
            if (isCodeName && sources.isEngineOrBackendSymbol(resolved)) names.add(resolved.name);
        }
        ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    return [...names];
}

class ReachabilityAnalysis {
    private readonly names = new Set<string>();
    private readonly warnings: string[] = [];
    private readonly listsBroughtByData = new Set<CatalogSystemList>();
    private readonly knownNames: ReadonlySet<string>;

    public constructor(private readonly sources: ProjectSources, private readonly summary: ProjectSchemaSummary) {
        this.knownNames = new Set([...ALL_CATALOG_SCHEMAS.filter(schema => TYPE_ROLES.has(schema.role)).map(schema => schema.name), ...summary.typeNames]);
    }

    public run(): ProjectReachability {
        for (const named of this.dataTypeNames()) this.addDataName(named);
        for (const binding of this.sources.manifest?.resources ?? []) this.names.add(binding.type);
        for (const name of this.sources.manifest?.keep ?? []) this.addKeptName(name);
        if (this.sources.manifest?.splash !== undefined) for (const name of SPLASH_SCREEN_TYPE_NAMES) this.names.add(name);
        const codeNames: ReadonlySet<string> = this.codeNames();
        for (const name of codeNames) this.addCodeName(name);
        for (const kind of this.summary.assetKinds) this.names.add(kind);
        if (this.summary.mayNameAnyAssetKind) this.addEveryEngineAssetKind();
        this.closeOverAssetKinds();
        const names: ReadonlySet<string> = this.names;
        const isReachable = (schema: CatalogSchema) => names.has(schema.name);
        const isBrought = (list: CatalogSystemList) =>
            list.broughtBy.some(name => names.has(name))
            || (list.broughtByCode ?? NO_CODE_NAMES).some(name => codeNames.has(name))
            || this.listsBroughtByData.has(list);
        const engineSystemLists = ENGINE_SYSTEM_LISTS.filter(isBrought);
        for (const {source} of engineSystemLists) this.names.add(source.name);
        return {
            engineSchemas: ENGINE_CATALOG.filter(isReachable),
            engineSystemLists,
            engineCodeNames: codeNames,
            imageDecoders: this.imageDecoders(),
            warnings: this.warnings,
            hostSchemas: kind => BACKEND_CATALOG[kind].hostSchemas.filter(isReachable),
            otherBackendTypeNames: kind => uniqueSorted(BACKEND_SCHEMA_CATALOG
                .filter(schema => TYPE_ROLES.has(schema.role) && !BACKEND_CATALOG[kind].hostSchemas.includes(schema))
                .map(schema => schema.name)),
            passLists: kind => BACKEND_CATALOG[kind].passLists.filter(list => satisfiesAll(names, list.requiredTypes)),
        };
    }

    private addDataName(named: NamedType): void {
        this.names.add(named.name);
        if (!this.knownNames.has(named.name)) this.warnings.push(`${named.file} names "${named.name}", ${UNKNOWN_DATA_TYPE_WARNING}`);
    }

    private addKeptName(name: string): void {
        this.names.add(name);
        if (!this.knownNames.has(name) && !ASSET_TYPE_NAMES.has(name)) this.warnings.push(`${KEEP_MANIFEST_KEY}: "${name}" ${UNMATCHED_KEEP_WARNING}; remove it from ${PROJECT_MANIFEST_FILE}`);
    }

    private addCodeName(name: string): void {
        for (const schema of ALL_CATALOG_SCHEMAS) {
            if (schema.namedByCode && schema.className === name && TYPE_ROLES.has(schema.role)) this.names.add(schema.name);
        }
        for (const codeExport of ENGINE_CODE_EXPORTS) {
            if (codeExport.source.name === name) this.names.add(codeExport.brings);
        }
    }

    private addEveryEngineAssetKind(): void {
        for (const schema of ENGINE_CATALOG) {
            if (schema.role === "assetType") this.names.add(schema.name);
        }
    }

    private closeOverAssetKinds(): void {
        for (let added = true; added;) {
            added = false;
            for (const schema of ALL_CATALOG_SCHEMAS) {
                if (!this.names.has(schema.name)) continue;
                for (const kind of schema.assetKinds) {
                    if (this.names.has(kind)) continue;
                    this.names.add(kind);
                    added = true;
                }
            }
        }
    }

    private dataTypeNames(): NamedType[] {
        return listProjectFiles(this.sources.folder, isProjectDataDocument, this.sources.fileSystem).flatMap(path => {
            const file = this.sources.relativeFile(path);
            try {
                const document: unknown = JSON.parse(this.sources.fileSystem.readText(path));
                this.addListsBroughtByData(document);
                this.addAssetKindsHeldByResources(document);
                return uniqueSorted(typeNamesInDocument(document)).map(name => ({name, file}));
            } catch (error) {
                this.warnings.push(`${file} ${UNREADABLE_DATA_FILE_WARNING}: ${error instanceof Error ? error.message : String(error)}`);
                return [];
            }
        });
    }

    private addAssetKindsHeldByResources(document: unknown): void {
        for (const {name, resourceFields} of RESOURCES_WITH_FIELDS) {
            const fields = dataTypeFieldsOrUndefined(document, name), held = new Set<string>();
            for (const field of resourceFields ?? []) addHeldAssetKinds(field, isJsonObject(fields) ? fields[field.key] : undefined, held);
            for (const kind of held) this.names.add(kind);
        }
    }

    private addListsBroughtByData(document: unknown): void {
        for (const list of SYSTEM_LISTS_WITH_DATA_RULES) {
            if (this.listsBroughtByData.has(list)) continue;
            if ((list.broughtByData ?? NO_DATA_RULES).some(rule => documentMatchesDataRule(document, rule))) this.listsBroughtByData.add(list);
        }
    }

    private codeNames(): Set<string> {
        const names = new Set<string>();
        for (const file of this.sources.files) {
            for (const name of this.sources.extractFromFile(file, engineCodeNamesIn)) names.add(name);
        }
        return names;
    }

    private imageDecoders(): CatalogImageDecoder[] {
        const splashImage = this.sources.manifest?.splash?.image;
        const paths = [...listProjectFiles(this.sources.folder, () => true, this.sources.fileSystem), ...(splashImage === undefined ? [] : [splashImage])];
        const extensions = new Set(paths.map(path => extname(path).toLowerCase()));
        return IMAGE_DECODER_CATALOG.filter(decoder => decoder.extensions.some(extension => extensions.has(extension)));
    }
}

const reachabilityBySources = new WeakMap<ProjectSources, ProjectReachability>();

export function projectReachability(sources: ProjectSources, summary: ProjectSchemaSummary): ProjectReachability {
    const known = reachabilityBySources.get(sources);
    if (known !== undefined) return known;
    const reachability = new ReachabilityAnalysis(sources, summary).run();
    reachabilityBySources.set(sources, reachability);
    return reachability;
}

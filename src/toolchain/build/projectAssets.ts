import {existsSync} from "fs";
import {join} from "path";
import {registerBuiltinImageDecoders} from "../../engine/assets/image/builtinDecoders";
import type {AssetLoadOptions, FileSource, FileStat} from "../../engine/platform";
import {directoryFileSource, joinPath, normalizePath} from "../../engine/platform";
import {Mesh} from "../../engine/rendering/3d";
import {
    assetReferencePreloads,
    assetReferencesOfFields,
    MESH_ASSET_TYPE_NAME,
    PARENT_COMPONENT_NAME,
    parseDataAssetDocument,
    parseSceneDocument,
    PREFAB_FILE_SUFFIX,
    sceneAssetPaths,
} from "../../engine/scene";
import type {ComponentSchemaRegistry, SceneAssetReference, SceneDocument, SchemaEntry} from "../../engine/scene";
import {createProjectSchemaRegistry} from "../../engine/project/projectSchemas";
import {EDITOR_SCHEMAS} from "../../editor/world/editorSchemas";
import type {AssetManifestFile, AssetManifestPrefab, ProjectAssetManifest} from "../../hosts/web/projectAssetManifest";
import {documentPathsUnder, isSceneOrPrefab} from "../projectDocuments";
import {GENERATED_SCHEMAS_FILE} from "../projectLayout";
import {compareText} from "../generate/projectSources";
import {isWebProjectDataFile} from "./webDistFiles";

const WRITABLE = true;
const BYTES_PER_MB = 1024 * 1024;
export const ON_DEMAND_PREFAB_BYTES = 16 * BYTES_PER_MB;
const NO_SCHEMAS: readonly SchemaEntry[] = [];
const NO_SIDECAR_FILES: readonly string[] = [];
const PRELOAD_KEY_SEPARATOR = ":";

interface GeneratedSchemasModule {
    readonly generatedSchemas?: readonly SchemaEntry[];
}

export class RecordingFileSource implements FileSource {
    public readonly read = new Set<string>();
    public readonly statted = new Set<string>();

    public constructor(private readonly root: string, private readonly files: FileSource, writable: boolean = false) {
        if (writable) this.write = (path, bytes) => this.files.write!(this.resolve(path), bytes);
    }

    public write?: (path: string, bytes: Uint8Array) => void;

    public readBytes(path: string): Uint8Array {
        this.read.add(normalizePath(path));
        return this.files.readBytes(this.resolve(path));
    }

    public readText(path: string): string {
        this.read.add(normalizePath(path));
        return this.files.readText(this.resolve(path));
    }

    public exists(path: string): boolean {
        return this.files.exists(this.resolve(path));
    }

    public stat(path: string): FileStat {
        this.statted.add(normalizePath(path));
        return this.files.stat!(this.resolve(path));
    }

    private resolve(path: string): string {
        return joinPath(this.root, path);
    }
}

interface ProjectDocument {
    readonly path: string;
    readonly references: readonly SceneAssetReference[];
    readonly scene?: SceneDocument;
}

interface RecordedFiles {
    readonly read: ReadonlySet<string>;
    readonly statted: ReadonlySet<string>;
}

function describeError(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

function isPrefab(document: ProjectDocument): boolean {
    return document.scene !== undefined && document.path.toLowerCase().endsWith(PREFAB_FILE_SUFFIX);
}

function rootEntityName(prefab: SceneDocument, fallback: string): string {
    const root = prefab.entities.find(record => record.components[PARENT_COMPONENT_NAME] === undefined);
    return root?.name ?? fallback;
}

class ProjectAssetRecorder {
    private readonly writable: RecordingFileSource;
    private readonly projectFiles: RecordingFileSource;
    private readonly sidecarFiles = new Set<string>();
    private readonly defaultPreloads = new Map<string, boolean>();
    private readonly meshFiles = new Map<string, RecordedFiles>();
    private readonly otherFiles = new Map<string, RecordedFiles>();
    private readonly nestedFiles = new Map<string, readonly string[]>();

    public constructor(
        private readonly root: string,
        private readonly projectDirectory: string,
        private readonly base: AssetLoadOptions,
        private readonly registry: ComponentSchemaRegistry,
        private readonly onDemandPrefabBytes: number,
    ) {
        this.writable = new RecordingFileSource(root, base.files, WRITABLE);
        this.projectFiles = new RecordingFileSource(joinPath(root, projectDirectory), base.files);
    }

    public manifest(): ProjectAssetManifest {
        const documents = documentPathsUnder(join(this.root, this.projectDirectory)).map(path => this.document(path));
        for (const document of documents) for (const reference of document.references) this.record(reference);
        const files = this.files();
        const sizes = new Map(files.map(file => [file.path, file.statOnly === true ? 0 : file.size]));
        const onDemand = new Set(documents.filter(document => isPrefab(document) && this.fetchedBytes(document, sizes) > this.onDemandPrefabBytes));
        const upFront = new Set([...this.sidecarFiles, ...documents.filter(document => !onDemand.has(document)).flatMap(document => this.filesOf(document))]);
        const prefabs = documents.filter(isPrefab)
            .map(document => this.prefabEntry(document))
            .filter(prefab => prefab.files.length > 0);
        return {prefabs, files: files.map(file => file.statOnly === true || upFront.has(file.path) ? file : {...file, lazy: true})};
    }

    private filesOf(document: ProjectDocument): string[] {
        const visited = new Set<string>();
        const files: string[] = [];
        const visit = (path: string): void => {
            if (visited.has(path)) return;
            visited.add(path);
            const recorded = this.meshFiles.get(path) ?? this.otherFiles.get(path);
            if (recorded !== undefined) files.push(...recorded.read, ...recorded.statted);
            for (const nested of this.nestedFiles.get(path) ?? []) visit(nested);
        };
        for (const reference of document.references.filter(reference => this.preloads(reference))) visit(this.sitePath(reference.path));
        return files;
    }

    private fetchedBytes(document: ProjectDocument, sizes: ReadonlyMap<string, number>): number {
        return [...new Set(this.filesOf(document))].reduce((sum, path) => sum + (sizes.get(path) ?? 0), 0);
    }

    private sitePath(path: string): string {
        return normalizePath(joinPath(this.projectDirectory, path));
    }

    private preloads(reference: SceneAssetReference): boolean {
        if (reference.preload !== undefined) return reference.preload;
        const path = this.sitePath(reference.path), key = reference.kind + PRELOAD_KEY_SEPARATOR + path;
        let preloads = this.defaultPreloads.get(key);
        if (preloads === undefined) {
            try {
                preloads = assetReferencePreloads(reference, this.registry, this.projectFiles);
            } catch (error) {
                throw new Error(`could not read whether ${path} is preloaded: ${describeError(error)}`);
            }
            this.defaultPreloads.set(key, preloads);
        }
        return preloads;
    }

    private recordSidecars(reference: SceneAssetReference): void {
        for (const sidecar of this.registry.assetType(reference.kind)?.sidecarFiles?.(reference.path) ?? NO_SIDECAR_FILES) {
            const path = this.sitePath(sidecar);
            if (this.sidecarFiles.has(path) || !this.projectFiles.exists(sidecar)) continue;
            const recorder = new RecordingFileSource(this.root, this.base.files);
            recorder.readBytes(path);
            this.otherFiles.set(path, recorder);
            this.sidecarFiles.add(path);
        }
    }

    private document(path: string): ProjectDocument {
        try {
            return this.parsedDocument(path);
        } catch (error) {
            throw new Error(`could not read the asset references of ${this.sitePath(path)}: ${describeError(error)}`);
        }
    }

    private parsedDocument(path: string): ProjectDocument {
        const text = this.base.files.readText(joinPath(this.root, this.sitePath(path)));
        if (isSceneOrPrefab(path)) {
            const scene = parseSceneDocument(text, path);
            return {path, scene, references: sceneAssetPaths(scene, this.registry)};
        }
        const asset = parseDataAssetDocument(text, path);
        const schema = this.registry.resourceByName(asset.type);
        return {path, references: schema === undefined ? [] : assetReferencesOfFields(schema.fields, asset.fields)};
    }

    private record(reference: SceneAssetReference): void {
        const path = this.sitePath(reference.path);
        if (isWebProjectDataFile(path) || this.meshFiles.has(path) || this.otherFiles.has(path)) return;
        this.recordSidecars(reference);
        if (reference.kind === MESH_ASSET_TYPE_NAME) {
            this.meshFiles.set(path, this.recordMesh(reference.path));
            return;
        }
        const recorder = new RecordingFileSource(this.root, this.base.files);
        const exists = recorder.exists(path);
        if (exists) recorder.readBytes(path);
        this.otherFiles.set(path, recorder);
        if (exists) this.recordReferencedAssets(reference, path);
    }

    private recordReferencedAssets(reference: SceneAssetReference, path: string): void {
        const assetType = this.registry.assetType(reference.kind);
        if (assetType?.referencedAssets === undefined) return;
        let nested: readonly SceneAssetReference[];
        try {
            nested = assetType.referencedAssets(reference.path, new RecordingFileSource(joinPath(this.root, this.projectDirectory), this.base.files));
        } catch (error) {
            throw new Error(`could not read the files that ${path} names: ${describeError(error)}`);
        }
        this.nestedFiles.set(path, nested.map(nestedReference => this.sitePath(nestedReference.path)));
        for (const nestedReference of nested) this.record(nestedReference);
    }

    private recordMesh(projectPath: string): RecordedFiles {
        const recorder = new RecordingFileSource(this.root, this.base.files);
        try {
            Mesh.fromFile(projectPath, {files: directoryFileSource(this.writable, this.projectDirectory), inflate: this.base.inflate});
            Mesh.fromFile(projectPath, {files: directoryFileSource(recorder, this.projectDirectory), inflate: this.base.inflate});
        } catch (error) {
            throw new Error(`could not load the mesh ${this.sitePath(projectPath)} that a scene, prefab or data asset names: ${describeError(error)}`);
        }
        return recorder;
    }

    private prefabEntry(document: ProjectDocument): AssetManifestPrefab {
        const meshes = document.references.filter(reference => reference.kind === MESH_ASSET_TYPE_NAME).map(reference => this.sitePath(reference.path));
        return {name: rootEntityName(document.scene!, document.path), path: document.path, meshes, files: [...new Set(this.filesOf(document))].sort(compareText)};
    }

    private files(): AssetManifestFile[] {
        const recorded = [...this.meshFiles.values(), ...this.otherFiles.values()];
        const read = new Set(recorded.flatMap(files => [...files.read]));
        const paths = new Set(recorded.flatMap(files => [...files.read, ...files.statted]));
        const stats = new RecordingFileSource(this.root, this.base.files);
        return [...paths].sort(compareText).map((path): AssetManifestFile => {
            const {size, mtimeMs} = stats.stat(path);
            return read.has(path) ? {path, size, mtimeMs} : {path, size, mtimeMs, statOnly: true};
        });
    }
}

export function buildProjectAssetManifest(
    root: string,
    projectDirectory: string,
    base: AssetLoadOptions,
    registry: ComponentSchemaRegistry,
    onDemandPrefabBytes: number = ON_DEMAND_PREFAB_BYTES,
): ProjectAssetManifest {
    registerBuiltinImageDecoders();
    return new ProjectAssetRecorder(root, projectDirectory, base, registry, onDemandPrefabBytes).manifest();
}

export async function projectAssetRegistry(projectFolder: string): Promise<ComponentSchemaRegistry> {
    const schemasModule = join(projectFolder, GENERATED_SCHEMAS_FILE);
    const generated = existsSync(schemasModule)
        ? await import(schemasModule) as GeneratedSchemasModule
        : {};
    return createProjectSchemaRegistry({hostSchemas: EDITOR_SCHEMAS, schemas: generated.generatedSchemas ?? NO_SCHEMAS});
}

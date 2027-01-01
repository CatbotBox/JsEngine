import {registerBuiltinImageDecoders} from "../../engine/assets/image/builtinDecoders";
import {inflate} from "../../engine/assets/image/inflate";
import {errorText} from "../../engine/debugging/errorText";
import {normalizePath} from "../../engine/platform";
import type {FileSource, FileStat} from "../../engine/platform";
import {createProjectSchemaRegistry} from "../../engine/project/projectSchemas";
import type {SchemaEntry} from "../../engine/scene";
import {EDITOR_SCHEMAS} from "../../editor/world/editorSchemas";
import {ON_DEMAND_PREFAB_BYTES, ProjectAssetRecorder} from "../build/projectAssetRecorder";
import type {AssetListing, AssetListingAnswer, AssetListingRequest, ListedProjectFile} from "./assetListingEntry";

const PROJECT_ROOT = "";
const PROJECT_DIRECTORY = ".";

class ListedFiles implements FileSource {
    public readonly written = new Map<string, ListedProjectFile>();
    private readonly files: Map<string, ListedProjectFile>;

    public constructor(files: readonly ListedProjectFile[]) {
        this.files = new Map(files.map(file => [file.path, file]));
    }

    public readBytes(path: string): Uint8Array {
        return this.fileAt(path).bytes;
    }

    public readText(path: string): string {
        return new TextDecoder().decode(this.fileAt(path).bytes);
    }

    public exists(path: string): boolean {
        return this.files.has(normalizePath(path));
    }

    public stat(path: string): FileStat {
        const {bytes, mtimeMs} = this.fileAt(path);
        return {size: bytes.length, mtimeMs};
    }

    public write(path: string, bytes: Uint8Array): void {
        const file: ListedProjectFile = {path: normalizePath(path), bytes: bytes.slice(), mtimeMs: Date.now()};
        this.files.set(file.path, file);
        this.written.set(file.path, file);
    }

    private fileAt(path: string): ListedProjectFile {
        const file = this.files.get(normalizePath(path));
        if (file === undefined) throw new Error(`${path} is not a file of the project`);
        return file;
    }
}

export function assetListingOf({files: projectFiles, sources}: AssetListingRequest, schemas: readonly SchemaEntry[]): AssetListing {
    registerBuiltinImageDecoders();
    const files = new ListedFiles(projectFiles), registry = createProjectSchemaRegistry({hostSchemas: EDITOR_SCHEMAS, schemas});
    const manifest = new ProjectAssetRecorder(PROJECT_ROOT, sources, PROJECT_DIRECTORY, {files, inflate}, registry, ON_DEMAND_PREFAB_BYTES).manifest();
    return {manifest, writtenFiles: [...files.written.values()]};
}

function answerTo(request: AssetListingRequest, schemas: readonly SchemaEntry[]): AssetListingAnswer {
    try {
        return {listing: assetListingOf(request, schemas)};
    } catch (error) {
        return {error: errorText(error)};
    }
}

export function answerAssetListings(schemas: readonly SchemaEntry[]): void {
    addEventListener("message", ({data}: MessageEvent<AssetListingRequest>) => postMessage(answerTo(data, schemas)));
}

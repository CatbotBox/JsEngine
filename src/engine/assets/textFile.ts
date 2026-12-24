import type {FileSource} from "../platform/platform";
import type {AssetType} from "../scene/assetTypes";
import type {SchemaEntry} from "../scene/schemaEntries";
import {errorText} from "../debugging/errorText";

export const TEXT_FILE_ASSET_TYPE_NAME = "textFile";

export const TEXT_FILE_SUFFIXES: readonly string[] = [".md", ".txt"];

const PRELOADS_BY_DEFAULT = false;

export class TextFile {
    private _text: string | undefined;

    public constructor(public readonly sourcePath: string, private readonly files: FileSource) {
    }

    public static fromFile(path: string, files: FileSource): TextFile {
        if (!files.exists(path)) throw new Error(`Text file "${path}" was not found`);
        return new TextFile(path, files);
    }

    public get text(): string {
        return this._text ??= this.readText();
    }

    private readText(): string {
        try {
            return this.files.readText(this.sourcePath);
        } catch (error) {
            throw new Error(`Text file "${this.sourcePath}" could not be read: ${errorText(error)}. `
                + `Text files are fetched when asked for: await world.resources.get(AssetFiles).files.ensureLoaded(["${this.sourcePath}"]) before reading .text`);
        }
    }
}

export const TEXT_FILE_ASSET_TYPE: AssetType<TextFile> = {
    name: TEXT_FILE_ASSET_TYPE_NAME,
    valueName: "TextFile",
    fileSuffixes: TEXT_FILE_SUFFIXES,
    preloadsByDefault: () => PRELOADS_BY_DEFAULT,
    isAsset: (value): value is TextFile => value instanceof TextFile,
    load: (path, loader) => loader.loadCached(TEXT_FILE_ASSET_TYPE_NAME, path, () => TextFile.fromFile(path, loader.loadOptions.files)),
    pathOf: file => file.sourcePath,
};

export const TEXT_FILE_ASSET_TYPE_ENTRY: SchemaEntry = {kind: "assetType", type: TEXT_FILE_ASSET_TYPE};

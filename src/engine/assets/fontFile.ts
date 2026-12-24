import type {AssetType} from "../scene/assetTypes";
import type {SchemaEntry} from "../scene/schemaEntries";

export const FONT_FILE_ASSET_TYPE_NAME = "fontFile";

export const FONT_FILE_SUFFIXES: readonly string[] = [".woff2", ".ttf", ".otf"];

const PRELOADS_BY_DEFAULT = false;

export class FontFile {
    public constructor(public readonly sourcePath: string) {
    }
}

export const FONT_FILE_ASSET_TYPE: AssetType<FontFile> = {
    name: FONT_FILE_ASSET_TYPE_NAME,
    valueName: "FontFile",
    fileSuffixes: FONT_FILE_SUFFIXES,
    preloadsByDefault: () => PRELOADS_BY_DEFAULT,
    isAsset: (value): value is FontFile => value instanceof FontFile,
    load: (path, loader) => loader.loadCached(FONT_FILE_ASSET_TYPE_NAME, path, () => new FontFile(path)),
    pathOf: file => file.sourcePath,
};

export const FONT_FILE_ASSET_TYPE_ENTRY: SchemaEntry = {kind: "assetType", type: FONT_FILE_ASSET_TYPE};

import {existsSync, readFileSync} from "fs";
import {join} from "path";
import {parseDataAssetDocument} from "../../engine/scene/dataAssetDocument";
import type {DataAssetDocument} from "../../engine/scene/dataAssetDocument";
import {parseDataAssetSchema} from "../../engine/scene/dataAssetSchema";
import type {DataAssetSchema} from "../../engine/scene/dataAssetSchemaTypes";
import type {SceneJsonObject} from "../../engine/scene/sceneDocument";
import {CliError} from "../cliArguments";
import {ENGINE_ASSET_VALUE_SOURCES} from "./engineCatalog";
import type {ProjectSources} from "./projectSources";

export const UNREADABLE_CONFIG_ASSET_WARNING = "could not be read for a config schema";

export interface ConfigAsset {
    readonly path: string;
    readonly schema: DataAssetSchema;
    readonly fields: SceneJsonObject;
}

export interface ConfigAssets {
    readonly assets: readonly ConfigAsset[];
    readonly warnings: readonly string[];
}

interface TypedDocument {
    readonly path: string;
    readonly document: DataAssetDocument;
}

function messageOf(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

function typedDocuments(sources: ProjectSources, warnings: string[]): TypedDocument[] {
    const typed: TypedDocument[] = [];
    for (const binding of sources.manifest?.resources ?? []) {
        const file = join(sources.folder, binding.path);
        if (!existsSync(file)) continue;
        let document: DataAssetDocument;
        try {
            document = parseDataAssetDocument(readFileSync(file, "utf8"), binding.path);
        } catch (error) {
            warnings.push(`${binding.path} ${UNREADABLE_CONFIG_ASSET_WARNING}: ${messageOf(error)}`);
            continue;
        }
        if (document.schema === undefined) continue;
        if (document.type !== binding.type) throw new CliError(`${binding.path} holds a ${document.type}, but the project manifest binds it as ${binding.type}`);
        typed.push({path: binding.path, document});
    }
    return typed;
}

function configAssetOf(typed: TypedDocument, assetTypes: ReadonlySet<string>): ConfigAsset {
    try {
        return {path: typed.path, schema: parseDataAssetSchema(typed.document, {path: typed.path, assetTypes})!, fields: typed.document.fields};
    } catch (error) {
        throw new CliError(messageOf(error));
    }
}

export function projectConfigAssets(sources: ProjectSources): ConfigAssets {
    const warnings: string[] = [];
    const typed = typedDocuments(sources, warnings);
    const assetTypes = new Set([...ENGINE_ASSET_VALUE_SOURCES.keys(), ...typed.map(each => each.document.type)]);
    return {assets: typed.map(each => configAssetOf(each, assetTypes)), warnings};
}

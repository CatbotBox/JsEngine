import {existsSync, readFileSync} from "fs";
import {join} from "path";
import {parseDataAssetDocumentWithSchema} from "../../engine/scene/dataAssetSchemaDocument";
import type {TypedDataAssetDocument} from "../../engine/scene/dataAssetSchemaDocument";
import {parseDataAssetSchema} from "../../engine/scene/dataAssetSchema";
import type {DataAssetSchema} from "../../engine/scene/dataAssetSchemaTypes";
import {CliError} from "../cliArguments";
import {ENGINE_ASSET_VALUE_SOURCES} from "./engineCatalog";
import {engineEnumAlias} from "./engineEnumAliases";
import type {ProjectSources} from "./projectSources";
import {errorText} from "../../engine/debugging/errorText";

export const UNREADABLE_RESOURCE_ASSET_WARNING = "could not be read for its schema";

export interface ResourceAsset {
    readonly path: string;
    readonly schema: DataAssetSchema;
}

export interface ResourceAssets {
    readonly assets: readonly ResourceAsset[];
    readonly warnings: readonly string[];
}

interface TypedDocument {
    readonly path: string;
    readonly document: TypedDataAssetDocument;
}

function typedDocuments(sources: ProjectSources, warnings: string[]): TypedDocument[] {
    const typed: TypedDocument[] = [];
    for (const binding of sources.manifest?.resources ?? []) {
        const file = join(sources.folder, binding.path);
        if (!existsSync(file)) continue;
        let document: TypedDataAssetDocument;
        try {
            document = parseDataAssetDocumentWithSchema(readFileSync(file, "utf8"), binding.path);
        } catch (error) {
            warnings.push(`${binding.path} ${UNREADABLE_RESOURCE_ASSET_WARNING}: ${errorText(error)}`);
            continue;
        }
        if (document.schema === undefined) continue;
        if (document.type !== binding.type) throw new CliError(`${binding.path} holds a ${document.type}, but the project manifest binds it as ${binding.type}`);
        typed.push({path: binding.path, document});
    }
    return typed;
}

function resourceAssetOf(typed: TypedDocument, assetTypes: ReadonlySet<string>, repoRoot: string): ResourceAsset {
    const engineEnumMembers = (typeName: string) => engineEnumAlias(repoRoot, typeName)?.members;
    try {
        return {path: typed.path, schema: parseDataAssetSchema(typed.document, {path: typed.path, assetTypes, engineEnumMembers})!};
    } catch (error) {
        throw new CliError(errorText(error));
    }
}

export function projectResourceAssets(sources: ProjectSources): ResourceAssets {
    const warnings: string[] = [];
    const typed = typedDocuments(sources, warnings);
    const assetTypes = new Set([...ENGINE_ASSET_VALUE_SOURCES.keys(), ...typed.map(each => each.document.type)]);
    return {assets: typed.map(each => resourceAssetOf(each, assetTypes, sources.repoRoot)), warnings};
}

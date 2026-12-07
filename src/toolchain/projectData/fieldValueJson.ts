import {existsSync} from "fs";
import {join} from "path";
import {decodeFieldValue, encodeFieldValue, isBuiltInAssetPath, isSceneJsonObject, readSceneEntityId} from "../../engine/scene";
import type {
    AssetFieldType,
    ComponentSchemaRegistry,
    EntityFieldType,
    FieldDecodeContext,
    FieldEncodeContext,
    FieldType,
    SceneJsonObject,
    SceneJsonValue,
    StructFieldType,
} from "../../engine/scene";
import {usageError} from "../cliArguments";
import {closeMatchHint} from "./closeMatchHint";
import {encodedStructDefault} from "./schemaDefaults";

export interface FieldValueChecks {
    readonly registry: ComponentSchemaRegistry;
    readonly projectFolder: string;
    readonly entityIds: ReadonlySet<number>;
    readonly entitiesHolder: string;
}

export const ENTITIES_OF_THE_FILE = "this file";

const MEMBER_SEPARATOR = ".";
const ASSET_PATH_KEY = "path";

function messageOf(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

function ignore(): void {
}

function leafDecoding(registry: ComponentSchemaRegistry): FieldDecodeContext {
    return {entityOf: () => undefined, reportDanglingEntity: ignore, fieldTypes: registry};
}

function leafEncoding(registry: ComponentSchemaRegistry): FieldEncodeContext {
    return {sceneIdOf: () => undefined, reportDanglingEntity: ignore, reportUnsavedAsset: ignore, fieldTypes: registry};
}

export function parseValueArgument(text: string): SceneJsonValue {
    try {
        return JSON.parse(text) as SceneJsonValue;
    } catch {
        return text;
    }
}

export function parseObjectArgument(text: string, label: string): SceneJsonObject {
    const value = parseValueArgument(text);
    if (!isSceneJsonObject(value)) throw usageError(`${label} must be a JSON object of fields, e.g. '{"points": 3}'; got ${text}`);
    return value;
}

export class FieldValueChecker {
    public constructor(private readonly checks: FieldValueChecks) {
    }

    public canonical(type: FieldType, json: SceneJsonValue, label: string): SceneJsonValue {
        switch (type.kind) {
            case "list":
                if (!Array.isArray(json)) throw usageError(`${label} must be a list; got ${JSON.stringify(json)}`);
                return json.map((element, index) => this.canonical(type.element, element, `${label}${MEMBER_SEPARATOR}${index}`));
            case "struct":
                return this.canonicalStruct(type, json, label);
            case "asset":
                return this.canonicalAsset(type, json, label);
            case "entity":
                return this.canonicalEntity(type, json, label);
            default:
                return this.canonicalLeaf(type, json, label);
        }
    }

    private canonicalLeaf(type: FieldType, json: SceneJsonValue, label: string): SceneJsonValue {
        try {
            const value = decodeFieldValue(type, json, leafDecoding(this.checks.registry), label);
            return encodeFieldValue(type, value, leafEncoding(this.checks.registry), label);
        } catch (error) {
            throw usageError(messageOf(error));
        }
    }

    private canonicalEntity(type: EntityFieldType, json: SceneJsonValue, label: string): SceneJsonValue {
        let id: number | null;
        try {
            id = readSceneEntityId(json, label);
        } catch (error) {
            throw usageError(messageOf(error));
        }
        if (id === null && !type.nullable) throw usageError(`${label} needs an entity id; it cannot be null`);
        if (id !== null && !this.checks.entityIds.has(id)) throw usageError(`${label} refers to entity ${id}, which is not in ${this.checks.entitiesHolder}`);
        return id;
    }

    private canonicalStruct(type: StructFieldType, json: SceneJsonValue, label: string): SceneJsonValue {
        if (json === null && type.nullable === true) return null;
        if (!isSceneJsonObject(json)) throw usageError(`${label} must be an object of ${type.typeName ?? "the struct"}'s fields; got ${JSON.stringify(json)}`);
        const keys = type.fields.map(member => member.key);
        const unknownKey = Object.keys(json).find(key => !keys.includes(key));
        if (unknownKey !== undefined) throw usageError(`${label} has no field "${unknownKey}"${closeMatchHint(unknownKey, keys)}`);
        const defaults = encodedStructDefault(this.checks.registry, type, label);
        const canonical: SceneJsonObject = {};
        for (const member of type.fields) {
            const given = json[member.key];
            const memberLabel = `${label}${MEMBER_SEPARATOR}${member.key}`;
            canonical[member.key] = given === undefined ? (isSceneJsonObject(defaults) ? defaults[member.key] ?? null : null) : this.canonical(member, given, memberLabel);
        }
        return canonical;
    }

    private canonicalAsset(type: AssetFieldType, json: SceneJsonValue, label: string): SceneJsonValue {
        if (json === null) return null;
        const assetType = this.checks.registry.assetType(type.assetType);
        if (assetType === undefined) throw usageError(`${label}: the asset type "${type.assetType}" is not registered`);
        if (!isSceneJsonObject(json)) throw usageError(`${label} must be {"path": "<file>"} or null; got ${JSON.stringify(json)}`);
        if (json[ASSET_PATH_KEY] === undefined && assetType.inline?.matches(json) === true) return json;
        const path = json[ASSET_PATH_KEY];
        if (typeof path !== "string" || path.length === 0) throw usageError(`${label} must be {"path": "<file>"} or null; got ${JSON.stringify(json)}`);
        const extraKey = Object.keys(json).find(key => key !== ASSET_PATH_KEY);
        if (extraKey !== undefined) throw usageError(`${label} holds only "${ASSET_PATH_KEY}"; drop "${extraKey}"`);
        if (isBuiltInAssetPath(path)) return {[ASSET_PATH_KEY]: path};
        const suffixes = assetType.fileSuffixes;
        if (suffixes.length > 0 && !suffixes.some(suffix => path.toLowerCase().endsWith(suffix.toLowerCase()))) {
            throw usageError(`${label} needs a ${type.assetType} file ending in ${suffixes.join(" or ")}; got "${path}"`);
        }
        if (!existsSync(join(this.checks.projectFolder, path))) throw usageError(`${label} names "${path}", which is not a file in the project`);
        return {[ASSET_PATH_KEY]: path};
    }
}

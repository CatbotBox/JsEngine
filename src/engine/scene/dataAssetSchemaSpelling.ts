import {dataAssetLabel} from "./dataAssetDocument";
import {SCHEMA_FIELD_KINDS} from "./dataAssetSchemaTypes";
import type {DataAssetSchemaOptions, SchemaEnumType, SchemaField, SchemaFieldKind, SchemaNamedType, SchemaStructType, SchemaType} from "./dataAssetSchemaTypes";
import type {EnumMember} from "./fieldSchema";
import {describeJson, isSceneJsonObject} from "./sceneDocument";
import type {SceneJsonObject, SceneJsonValue} from "./sceneDocument";

const NULLABLE_SUFFIX = "?";
const ASSET_SPELLING = /^asset<([^<>]*)>$/;
const ENUM_SPELLING = /^enum<([^<>]*)>$/;
const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const MEMBER_SEPARATOR = "|";
const MEMBER_VALUE_SEPARATOR = "=";
const LIST_ELEMENT_COUNT = 1;
const FIELD_KINDS: ReadonlySet<string> = new Set(SCHEMA_FIELD_KINDS);
const NULLABLE_KINDS: ReadonlySet<string> = new Set(["number", "integer", "string", "asset", "struct"]);

export function schemaError(path: string | undefined, keyPath: string, problem: string): Error {
    return new Error(`${dataAssetLabel(path)}: ${keyPath}: ${problem}`);
}

export class SchemaSpellingReader {
    private readonly resolved = new Map<string, SchemaNamedType>();
    private readonly resolving = new Set<string>();

    public constructor(private readonly rawTypes: SceneJsonObject, private readonly options: DataAssetSchemaOptions) {
    }

    public namedTypes(): ReadonlyMap<string, SchemaNamedType> {
        return new Map(Object.keys(this.rawTypes).map(name => [name, this.named(name, `types.${name}`)]));
    }

    public fieldsOf(raw: SceneJsonObject, keyPath: string): SchemaField[] {
        return Object.keys(raw).map(key => ({key, ...this.type(raw[key], `${keyPath}.${key}`)}));
    }

    private error(keyPath: string, problem: string): Error {
        return schemaError(this.options.path, keyPath, problem);
    }

    private type(raw: SceneJsonValue, keyPath: string): SchemaType {
        if (typeof raw === "string") return this.spelled(raw, keyPath);
        if (Array.isArray(raw)) {
            if (raw.length !== LIST_ELEMENT_COUNT) throw this.error(keyPath, `a list type is a one-element array, got ${raw.length} elements`);
            return {kind: "list", element: this.type(raw[0], `${keyPath}[]`)};
        }
        if (isSceneJsonObject(raw)) return this.struct(raw, keyPath, undefined);
        throw this.error(keyPath, `a type is a string, an object or a one-element array, got ${describeJson(raw)}`);
    }

    private struct(raw: SceneJsonObject, keyPath: string, typeName: string | undefined): SchemaStructType {
        const fields = this.fieldsOf(raw, keyPath);
        if (fields.length === 0) throw this.error(keyPath, "a struct needs at least one field");
        return {kind: "struct", fields, nullable: false, ...(typeName === undefined ? {} : {typeName})};
    }

    private spelled(text: string, keyPath: string): SchemaType {
        const isNullable = text.endsWith(NULLABLE_SUFFIX);
        const type = this.baseType(isNullable ? text.slice(0, -NULLABLE_SUFFIX.length) : text, keyPath);
        if (!isNullable) return type;
        if (!NULLABLE_KINDS.has(type.kind)) throw this.error(keyPath, `"${text}": ${type.kind} types cannot be nullable`);
        return {...type, nullable: true} as SchemaType;
    }

    private baseType(text: string, keyPath: string): SchemaType {
        if (FIELD_KINDS.has(text)) return {kind: text as SchemaFieldKind, nullable: false};
        const asset = ASSET_SPELLING.exec(text);
        if (asset !== null) {
            if (!this.options.assetTypes.has(asset[1])) throw this.error(keyPath, `"${asset[1]}" is not a registered asset type`);
            return {kind: "asset", assetType: asset[1], nullable: false};
        }
        const enumSpelling = ENUM_SPELLING.exec(text);
        if (enumSpelling !== null) return this.enumOf(enumSpelling[1], keyPath, undefined);
        if (!IDENTIFIER.test(text)) throw this.error(keyPath, `"${text}" is not a type spelling`);
        if (this.rawTypes[text] === undefined) throw this.error(keyPath, `"${text}" is not a field kind and names no entry in types`);
        return this.named(text, keyPath);
    }

    private enumOf(spelledMembers: string, keyPath: string, typeName: string | undefined): SchemaEnumType {
        const members: EnumMember[] = spelledMembers.split(MEMBER_SEPARATOR).map(spelled => {
            const separatorAt = spelled.indexOf(MEMBER_VALUE_SEPARATOR);
            const name = separatorAt < 0 ? spelled : spelled.slice(0, separatorAt);
            const value = separatorAt < 0 ? spelled : spelled.slice(separatorAt + MEMBER_VALUE_SEPARATOR.length);
            if (!IDENTIFIER.test(name) || value.length === 0) throw this.error(keyPath, `"${spelled}" is not an enum member; write Name=value or name`);
            return {name, value};
        });
        const repeated = members.find((member, index) => members.findIndex(other => other.name === member.name || other.value === member.value) !== index);
        if (repeated !== undefined) throw this.error(keyPath, `enum member "${repeated.name}" repeats a name or value`);
        return {kind: "enum", members, ...(typeName === undefined ? {} : {typeName})};
    }

    private named(name: string, keyPath: string): SchemaNamedType {
        const known = this.resolved.get(name);
        if (known !== undefined) return known;
        if (!IDENTIFIER.test(name) || FIELD_KINDS.has(name)) throw this.error(`types.${name}`, "a types name is an identifier other than a field kind");
        if (this.resolving.has(name)) throw this.error(keyPath, `"${name}" refers to itself`);
        this.resolving.add(name);
        const resolved = this.namedDefinition(name, this.rawTypes[name]);
        this.resolving.delete(name);
        this.resolved.set(name, resolved);
        return resolved;
    }

    private namedDefinition(name: string, raw: SceneJsonValue): SchemaNamedType {
        const keyPath = `types.${name}`;
        if (isSceneJsonObject(raw)) return this.struct(raw, keyPath, name);
        const enumSpelling = typeof raw === "string" ? ENUM_SPELLING.exec(raw) : null;
        if (enumSpelling === null) throw this.error(keyPath, `a types entry is a struct object or an enum<...>, got ${describeJson(raw)}`);
        return this.enumOf(enumSpelling[1], keyPath, name);
    }
}

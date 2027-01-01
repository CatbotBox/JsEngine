import type {SchemaEnumType, SchemaField, SchemaNamedType, SchemaStructType, SchemaType} from "../../engine/scene/dataAssetSchemaTypes";
import type {EnumMember} from "../../engine/scene/fieldSchema";
import {CliError} from "../cliArguments";
import type {ResourceAsset} from "./resourceAssets";

export interface ResourceEnum {
    readonly name: string;
    readonly members: readonly EnumMember[];
}

export interface ResourceClass {
    readonly name: string;
    readonly fields: readonly SchemaField[];
}

const ENGINE_DECLARER = "the engine";
const NAME_PART_SEPARATOR = /[^A-Za-z0-9_$]+/;

function namePart(key: string): string {
    return key.split(NAME_PART_SEPARATOR).filter(part => part.length > 0).map(part => part.charAt(0).toUpperCase() + part.slice(1)).join("");
}

function isInlineNamedType(type: SchemaType): type is SchemaNamedType {
    return (type.kind === "struct" || type.kind === "enum") && type.typeName === undefined;
}

export class ResourceDeclarations {
    public readonly enums: ResourceEnum[] = [];
    public readonly structs: ResourceClass[] = [];
    public readonly resources: ResourceClass[] = [];
    private readonly inlineNames = new Map<SchemaType, string>();
    private readonly declarers = new Map<string, string>();

    public constructor(reservedNames: Iterable<string>) {
        for (const name of reservedNames) this.declarers.set(name, ENGINE_DECLARER);
    }

    public nameOf(type: SchemaEnumType | SchemaStructType): string {
        const name = type.typeName ?? this.inlineNames.get(type);
        if (name === undefined) throw new Error("a resource type was used before it was declared");
        return name;
    }

    public declareAsset(asset: ResourceAsset): void {
        const {type, types, fields} = asset.schema;
        for (const [name, named] of types) this.declareNamed(name, named, asset.path);
        this.declare(type, asset.path);
        this.declareFields(fields, type, asset.path);
        this.resources.push({name: type, fields});
    }

    private declare(name: string, path: string): void {
        const declarer = this.declarers.get(name);
        if (declarer !== undefined) throw new CliError(`${path} declares the resource type ${name}, which ${declarer} already declares`);
        this.declarers.set(name, path);
    }

    private declareNamed(name: string, type: SchemaNamedType, path: string): void {
        this.declare(name, path);
        this.add(name, type, path);
    }

    private declareFields(fields: readonly SchemaField[], owner: string, path: string): void {
        for (const field of fields) this.declareInline(field, owner + namePart(field.key), path);
    }

    private declareInline(type: SchemaType, name: string, path: string): void {
        if (type.kind === "list") {
            this.declareInline(type.element, name, path);
            return;
        }
        if (!isInlineNamedType(type)) return;
        this.declare(name, path);
        this.inlineNames.set(type, name);
        this.add(name, type, path);
    }

    private add(name: string, type: SchemaNamedType, path: string): void {
        if (type.kind === "enum") {
            this.enums.push({name, members: type.members});
            return;
        }
        this.structs.push({name, fields: type.fields});
        this.declareFields(type.fields, name, path);
    }
}

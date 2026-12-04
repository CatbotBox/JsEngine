import {categoryOf, isSceneJsonObject, sceneJsonEquals} from "../../engine/scene";
import type {ComponentSchemaRegistry, EnumFieldType, FieldSchema, FieldType, SceneJsonValue, StructFieldType} from "../../engine/scene";
import {usageError} from "../cliArguments";
import {compareText} from "../generate/projectSources";
import {closeMatchHint} from "./closeMatchHint";
import {fieldTypeText} from "./fieldTypeText";
import {encodedFieldDefaults, encodedStructDefault} from "./schemaDefaults";
import type {FieldHolder} from "./schemaDefaults";
import {jsonText, textNode} from "./textTree";
import type {Inspection, TextNode} from "./textTree";

export interface FieldDescription {
    readonly key: string;
    readonly type: string;
    readonly default?: SceneJsonValue;
    readonly fields?: readonly FieldDescription[];
}

export type SchemaKind = "component" | "resource" | "struct" | "enum";

export interface SchemaDescription {
    readonly kind: SchemaKind;
    readonly name: string;
    readonly category?: string;
    readonly persistence?: string;
    readonly fields?: readonly FieldDescription[];
    readonly members?: readonly string[];
}

export interface NamedFieldTypes {
    readonly structs: ReadonlyMap<string, StructFieldType>;
    readonly enums: ReadonlyMap<string, EnumFieldType>;
}

const FIELDS_PERSISTENCE = "fields";
const NAME_SEPARATOR = ", ";

class NamedTypeCollector {
    public readonly structs = new Map<string, StructFieldType>();
    public readonly enums = new Map<string, EnumFieldType>();

    public addFields(fields: readonly FieldSchema[]): void {
        for (const field of fields) this.addType(field);
    }

    private addType(type: FieldType): void {
        switch (type.kind) {
            case "list":
                this.addType(type.element);
                return;
            case "enum":
                if (type.typeName !== undefined && !this.enums.has(type.typeName)) this.enums.set(type.typeName, type);
                return;
            case "struct":
                if (type.typeName !== undefined) {
                    if (this.structs.has(type.typeName)) return;
                    this.structs.set(type.typeName, type);
                }
                this.addFields(type.fields);
                return;
            default:
                return;
        }
    }
}

export function namedFieldTypes(registry: ComponentSchemaRegistry): NamedFieldTypes {
    const collector = new NamedTypeCollector();
    for (const schema of registry.schemas) collector.addFields(schema.fields);
    for (const schema of registry.resourceSchemas) collector.addFields(schema.fields);
    return collector;
}

function childDefaultOf(parentDefault: SceneJsonValue | undefined, key: string): SceneJsonValue | undefined {
    return isSceneJsonObject(parentDefault) ? parentDefault[key] : undefined;
}

class SchemaDescriber {
    private readonly namedDefaults = new Map<string, SceneJsonValue>();

    public constructor(private readonly registry: ComponentSchemaRegistry) {
    }

    public describeHolder(kind: SchemaKind, holder: FieldHolder, category: string | undefined, persistence: string | undefined): SchemaDescription {
        const defaults = encodedFieldDefaults(this.registry, holder);
        const optional = {
            ...(category === undefined ? {} : {category}),
            ...(persistence === undefined || persistence === FIELDS_PERSISTENCE ? {} : {persistence}),
        };
        return {kind, name: holder.name, ...optional, fields: this.describeFields(holder.fields, defaults)};
    }

    public describeStruct(name: string, type: StructFieldType): SchemaDescription {
        return {kind: "struct", name, fields: this.describeFields(type.fields, this.namedDefault(name, type))};
    }

    public describeEnum(name: string, type: EnumFieldType): SchemaDescription {
        return {kind: "enum", name, members: type.members.map(member => member.name)};
    }

    private namedDefault(name: string, type: StructFieldType): SceneJsonValue {
        let value = this.namedDefaults.get(name);
        if (value === undefined) {
            value = encodedStructDefault(this.registry, type, name);
            this.namedDefaults.set(name, value);
        }
        return value;
    }

    private describeFields(fields: readonly FieldSchema[], defaults: SceneJsonValue | undefined): FieldDescription[] {
        return fields.map(field => this.describeField(field, childDefaultOf(defaults, field.key)));
    }

    private describeField(field: FieldSchema, defaultValue: SceneJsonValue | undefined): FieldDescription {
        const type = fieldTypeText(field);
        const withDefault = defaultValue === undefined ? {} : {default: defaultValue};
        if (field.kind !== "struct") return {key: field.key, type, ...withDefault};
        if (field.typeName !== undefined) {
            const isTypeDefault = defaultValue !== undefined && sceneJsonEquals(defaultValue, this.namedDefault(field.typeName, field));
            return isTypeDefault ? {key: field.key, type} : {key: field.key, type, ...withDefault};
        }
        if (defaultValue === null) return {key: field.key, type, default: null};
        return {key: field.key, type, fields: this.describeFields(field.fields, defaultValue)};
    }
}

export function describeEverySchema(registry: ComponentSchemaRegistry): SchemaDescription[] {
    const describer = new SchemaDescriber(registry);
    const named = namedFieldTypes(registry);
    const byName = (a: SchemaDescription, b: SchemaDescription) => compareText(a.name, b.name);
    return [
        ...registry.schemas.map(schema => describer.describeHolder("component", schema, categoryOf(schema), schema.persistence)).sort(byName),
        ...registry.resourceSchemas.map(schema => describer.describeHolder("resource", schema, schema.category, undefined)).sort(byName),
        ...[
            ...[...named.structs].map(([name, type]) => describer.describeStruct(name, type)),
            ...[...named.enums].map(([name, type]) => describer.describeEnum(name, type)),
        ].sort(byName),
    ];
}

export function schemasNamed(described: readonly SchemaDescription[], names: readonly string[]): SchemaDescription[] {
    return names.flatMap(name => {
        const matches = described.filter(schema => schema.name === name);
        if (matches.length > 0) return matches;
        throw usageError(`the project has no component, resource or named type "${name}"${closeMatchHint(name, described.map(schema => schema.name))}`);
    });
}

function fieldNode(field: FieldDescription): TextNode {
    const defaultText = field.default === undefined ? "" : ` = ${jsonText(field.default)}`;
    return textNode(`${field.key}: ${field.type}${defaultText}`, (field.fields ?? []).map(fieldNode));
}

function headerText(schema: SchemaDescription): string {
    const category = schema.category === undefined ? "" : ` [${schema.category}]`;
    const persistence = schema.persistence === undefined ? "" : ` ${schema.persistence}`;
    return `${schema.kind} ${schema.name}${category}${persistence}`;
}

function memberNames(schema: SchemaDescription): readonly string[] {
    return schema.members ?? (schema.fields ?? []).map(field => field.key);
}

export function schemaSummaryNode(schema: SchemaDescription): TextNode {
    const names = memberNames(schema);
    return textNode(names.length === 0 ? headerText(schema) : `${headerText(schema)}: ${names.join(NAME_SEPARATOR)}`);
}

export function schemaDetailNode(schema: SchemaDescription): TextNode {
    const members = (schema.members ?? []).map(member => textNode(member));
    return textNode(headerText(schema), [...members, ...(schema.fields ?? []).map(fieldNode)]);
}

export function inspectSchemas(registry: ComponentSchemaRegistry, names: readonly string[]): Inspection {
    const described = describeEverySchema(registry);
    if (names.length === 0) return {json: {schemas: described}, nodes: described.map(schemaSummaryNode)};
    const chosen = schemasNamed(described, names);
    return {json: {schemas: chosen}, nodes: chosen.map(schemaDetailNode)};
}

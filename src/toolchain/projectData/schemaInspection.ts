import {categoryOf, isSceneJsonObject, sceneJsonEquals} from "../../engine/scene";
import type {ComponentSchemaRegistry, EnumFieldType, FieldSchema, FieldType, SceneJsonValue, StructFieldType} from "../../engine/scene";
import {usageError} from "../cliArguments";
import type {CliError} from "../cliArguments";
import {compareText} from "../textOrder";
import {SCHEMAS_COMMAND, validNamesHint} from "./closeMatchHint";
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

interface ChosenSchemas {
    readonly schemas: readonly SchemaDescription[];
    readonly detail: "fields" | "names";
}

interface SchemaGroup {
    readonly kind: SchemaKind;
    readonly category: string | undefined;
    readonly names: readonly string[];
}

const KINDS_IN_ORDER: readonly SchemaKind[] = ["component", "resource", "struct", "enum"];
const FIELD_TYPE_KINDS: readonly SchemaKind[] = ["struct", "enum"];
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

function schemasMatching(described: readonly SchemaDescription[], wanted: string): ChosenSchemas {
    const lower = wanted.toLowerCase();
    const exact = described.filter(schema => schema.name === wanted);
    if (exact.length > 0) return {schemas: exact, detail: "fields"};
    const ofKind = described.filter(schema => schema.kind === lower || schema.category?.toLowerCase() === lower);
    if (ofKind.length > 0) return {schemas: ofKind, detail: "names"};
    const partial = described.filter(schema => schema.name.toLowerCase().includes(lower));
    const ignoringCase = partial.filter(schema => schema.name.toLowerCase() === lower);
    if (ignoringCase.length > 0) return {schemas: ignoringCase, detail: "fields"};
    return {schemas: partial, detail: partial.length === 1 ? "fields" : "names"};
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

function schemaSummaryNode(schema: SchemaDescription): TextNode {
    const names = memberNames(schema);
    return textNode(names.length === 0 ? headerText(schema) : `${headerText(schema)}: ${names.join(NAME_SEPARATOR)}`);
}

function schemaDetailNode(schema: SchemaDescription): TextNode {
    const members = (schema.members ?? []).map(member => textNode(member));
    return textNode(headerText(schema), [...members, ...(schema.fields ?? []).map(fieldNode)]);
}

function groupLabel(kind: SchemaKind, category: string | undefined): string {
    return category === undefined ? kind : `${kind} [${category}]`;
}

function overviewGroups(described: readonly SchemaDescription[]): SchemaGroup[] {
    const groups = new Map<string, SchemaGroup & {readonly names: string[]}>();
    for (const {kind, category, name} of described) {
        const label = groupLabel(kind, category);
        const group = groups.get(label) ?? {kind, category, names: []};
        group.names.push(name);
        groups.set(label, group);
    }
    return [...groups].sort(([a, {kind}], [b, {kind: other}]) => KINDS_IN_ORDER.indexOf(kind) - KINDS_IN_ORDER.indexOf(other) || compareText(a, b)).map(([, group]) => group);
}

function groupNode({kind, category, names}: SchemaGroup): TextNode {
    const label = groupLabel(kind, category);
    return textNode(FIELD_TYPE_KINDS.includes(kind) ? `${label}: ${names.length} types of fields` : `${label}: ${names.join(NAME_SEPARATOR)}`);
}

function overview(described: readonly SchemaDescription[]): Inspection {
    const groups = overviewGroups(described);
    const shownJson = ({kind, category, names}: SchemaGroup) => FIELD_TYPE_KINDS.includes(kind) ? {kind, category, count: names.length} : {kind, category, names};
    return {json: {groups: groups.map(shownJson)}, nodes: groups.map(groupNode)};
}

function missingNamesError(missing: readonly string[], described: readonly SchemaDescription[]): CliError {
    const names = described.map(schema => schema.name);
    return usageError(missing.map(name => `the project has no component, resource or named type "${name}"${validNamesHint(name, names, SCHEMAS_COMMAND)}`).join("; "));
}

export function inspectSchemas(registry: ComponentSchemaRegistry, wanted: readonly string[]): Inspection {
    const described = describeEverySchema(registry);
    if (wanted.length === 0) return overview(described);
    const chosen = wanted.map(name => schemasMatching(described, name));
    const missing = wanted.filter((_, index) => chosen[index].schemas.length === 0);
    const found = chosen.filter(({schemas}) => schemas.length > 0);
    if (found.length === 0) throw missingNamesError(missing, described);
    return {
        json: {schemas: found.flatMap(({schemas}) => schemas)},
        nodes: found.flatMap(({schemas, detail}) => schemas.map(detail === "fields" ? schemaDetailNode : schemaSummaryNode)),
        ...(missing.length === 0 ? {} : {problem: missingNamesError(missing, described)}),
    };
}

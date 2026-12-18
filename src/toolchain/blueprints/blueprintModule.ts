import {isBlueprintAssetType} from "../../engine/blueprints/blueprintValues";
import type {BlueprintValue, BlueprintValueType} from "../../engine/blueprints/blueprintValues";
import {PREFAB_ASSET_TYPE_NAME} from "../../engine/scene/fieldSchema";
import {GENERATED_INDENT} from "../generate/generatedModule";
import type {BlueprintImport} from "./blueprintCatalog";
import type {CustomEvent} from "./blueprintCustomEvents";
import {ASSET_VALUE_TYPES, COMPONENT_CLASS, COMPONENT_SCHEMA, ENTITY_TYPE, NULL_ENTITY, READONLY_VEC_TYPE, VEC2, VEC3} from "./blueprintEngineNames";
import {EventQueueLines} from "./blueprintEventQueues";
import type {CustomEventCalls} from "./blueprintEventQueues";
import {BlueprintImports} from "./blueprintImports";
import {BlueprintNames} from "./blueprintNames";
import type {ModuleContext} from "./blueprintNodeDefinition";
import type {BlueprintScope} from "./blueprintScope";

export const STARTED_TAG_SUFFIX = "Started";
export const SYSTEM_SUFFIX = "System";
export const LOCAL_NAMES: readonly string[] = ["row", "wrote", "remaining", "input", "steps", "event", "action", "world", "entity"];
const VEC2_LENGTH = 2;
const VEC3_LENGTH = 3;
export const VECTOR_LENGTHS: Readonly<Record<"vec2" | "vec3", number>> = {vec2: VEC2_LENGTH, vec3: VEC3_LENGTH};

const VALUE_SEPARATOR = ", ";
const VECTOR_FACTORY = "alloc";
const ASSET_SCHEMA_METHOD = "asset";
const NO_ASSET = "undefined";

interface NamedText {
    readonly name: string;
    readonly lines: readonly string[];
}

interface OwnField {
    readonly key: string;
    readonly type: BlueprintValueType;
    readonly value: BlueprintValue;
}

export function vectorText(constructorName: string, values: readonly number[]): string {
    return `${constructorName}.${VECTOR_FACTORY}(${values.map(String).join(VALUE_SEPARATOR)})`;
}

function parameterNamesOf(scope: BlueprintScope): string[] {
    const functionInputs = scope.document.functions.flatMap(graphFunction => graphFunction.inputs);
    const eventParameters = [...scope.customEvents.values()].flatMap(event => event.parameters);
    return [...functionInputs, ...eventParameters].map(parameter => parameter.name);
}

function schemaCall(field: OwnField): string {
    const key = JSON.stringify(field.key);
    if (!isBlueprintAssetType(field.type)) return `.${field.type}(${key})`;
    const options = typeof field.value === "string" ? `${VALUE_SEPARATOR}{defaultPath: ${JSON.stringify(field.value)}}` : "";
    if (field.type === PREFAB_ASSET_TYPE_NAME) return `.${PREFAB_ASSET_TYPE_NAME}(${key}${options})`;
    return `.${ASSET_SCHEMA_METHOD}(${key}${VALUE_SEPARATOR}${JSON.stringify(field.type)}${options})`;
}

export class BlueprintModule implements ModuleContext {
    public readonly names = new BlueprintNames();
    public readonly componentName: string;
    public readonly tagName: string;
    public readonly systemName: string;
    private readonly imports = new BlueprintImports(this.names);
    private readonly constants = new Map<string, NamedText>();
    private readonly nodeConstants = new Map<string, NamedText>();
    private readonly constantsInOrder: NamedText[] = [];
    private readonly functions = new Map<string, NamedText>();
    private readonly eventQueues: EventQueueLines;

    public constructor(private readonly scope: BlueprintScope) {
        const name = scope.document.component.name;
        this.componentName = this.exactName(name);
        this.tagName = this.exactName(`${name}${STARTED_TAG_SUFFIX}`);
        this.systemName = this.exactName(`${name}${SYSTEM_SUFFIX}`);
        for (const graphFunction of scope.document.functions) this.exactName(graphFunction.name);
        for (const local of LOCAL_NAMES) this.names.claim(local);
        for (const parameter of parameterNamesOf(scope)) if (!this.names.isTaken(parameter)) this.names.claim(parameter);
        this.eventQueues = new EventQueueLines(this, scope.customEvents, scope.document.component);
    }

    public customEventCalls(event: CustomEvent, world: string): CustomEventCalls {
        return this.eventQueues.calls(event, world);
    }

    public eventQueueBlocks(): (readonly string[])[] {
        return this.eventQueues.blocks();
    }

    public eventQueueSystemLines(): string[] {
        return this.eventQueues.systemLines();
    }

    public value(source: BlueprintImport): string {
        return this.imports.value(source);
    }

    public type(source: BlueprintImport): string {
        return this.imports.type(source);
    }

    public constant(nameHint: string, text: string): string {
        return this.claimedConstant(this.constants, `${nameHint}\0${text}`, nameHint, text);
    }

    public nodeConstant(nodeId: string, nameHint: string, text: string): string {
        return this.claimedConstant(this.nodeConstants, `${nodeId}\0${nameHint}`, nameHint, text);
    }

    private claimedConstant(known: Map<string, NamedText>, key: string, nameHint: string, text: string): string {
        const existing = known.get(key);
        if (existing !== undefined) return existing.name;
        const name = this.names.claim(nameHint);
        const constant = {name, lines: [`const ${name} = ${text};`]};
        known.set(key, constant);
        this.constantsInOrder.push(constant);
        return name;
    }

    public moduleFunction(nameHint: string, lines: (name: string) => readonly string[]): string {
        const known = this.functions.get(nameHint);
        if (known !== undefined) return known.name;
        const name = this.names.claim(nameHint);
        this.functions.set(nameHint, {name, lines: lines(name)});
        return name;
    }

    public importLines(): string[] {
        return this.imports.lines();
    }

    public constantLines(): string[] {
        return this.constantsInOrder.flatMap(constant => constant.lines);
    }

    public functionBlocks(): (readonly string[])[] {
        return [...this.functions.values()].map(each => each.lines);
    }

    public componentLines(): string[] {
        const {document} = this.scope;
        const component = this.value(COMPONENT_CLASS), schema = this.value(COMPONENT_SCHEMA);
        const requires = document.component.requires.map(name => this.value(this.scope.catalog.types.get(name)!.source));
        const ownFields: OwnField[] = [
            ...document.variables.map(variable => ({key: variable.name, type: variable.type, value: variable.default})),
            ...this.scope.ownAssetFields.map(field => ({key: field.key, type: field.type, value: field.path})),
        ];
        const fields = ownFields.map(field => `${GENERATED_INDENT}public ${this.declarationOf(field)};`);
        return [
            `export class ${this.componentName} extends ${component} {`,
            ...(requires.length === 0 ? [] : [`${GENERATED_INDENT}public static readonly requires = [${requires.join(VALUE_SEPARATOR)}];`]),
            `${GENERATED_INDENT}public static readonly schema = ${schema}(${this.componentName}, ${JSON.stringify(this.componentName)})`,
            ...ownFields.map(field => `${GENERATED_INDENT}${GENERATED_INDENT}${schemaCall(field)}`),
            `${GENERATED_INDENT}${GENERATED_INDENT}.category(${JSON.stringify(document.component.category)})`,
            `${GENERATED_INDENT}${GENERATED_INDENT}.build();`,
            ...(fields.length === 0 ? [] : ["", ...fields]),
            ...this.eventQueues.raiseLines(),
            "}",
        ];
    }

    public tagLines(): string[] {
        const component = this.value(COMPONENT_CLASS), schema = this.value(COMPONENT_SCHEMA);
        return [
            `export class ${this.tagName} extends ${component} {`,
            `${GENERATED_INDENT}public static readonly schema = ${schema}(${this.tagName}, ${JSON.stringify(this.tagName)}).presenceOnly().build();`,
            "}",
        ];
    }

    private declarationOf(field: OwnField): string {
        if (isBlueprintAssetType(field.type)) return `${field.key}: ${this.type(ASSET_VALUE_TYPES[field.type])} | undefined = ${NO_ASSET}`;
        return `${field.key} = ${this.valueText(field.type, field.value)}`;
    }

    public valueText(type: BlueprintValueType, value: BlueprintValue): string {
        switch (type) {
            case "vec2":
                return vectorText(this.value(VEC2), value as readonly number[]);
            case "vec3":
                return vectorText(this.value(VEC3), value as readonly number[]);
            case "string":
                return JSON.stringify(value);
            case "entity":
                return this.value(NULL_ENTITY);
            default:
                return isBlueprintAssetType(type) ? NO_ASSET : String(value);
        }
    }

    public valueTypeText(type: BlueprintValueType): string {
        switch (type) {
            case "number":
            case "integer":
                return "number";
            case "boolean":
            case "string":
                return type;
            case "entity":
                return this.type(ENTITY_TYPE);
            case "vec2":
            case "vec3":
                return `${this.type(READONLY_VEC_TYPE)}<${VECTOR_LENGTHS[type]}>`;
            default:
                return `${this.type(ASSET_VALUE_TYPES[type])} | ${NO_ASSET}`;
        }
    }

    private exactName(name: string): string {
        const claimed = this.names.claim(name);
        if (claimed !== name) throw new Error(`the generated module could not name ${name}`);
        return claimed;
    }
}

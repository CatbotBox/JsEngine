import type {BlueprintDocument, BlueprintVariable} from "../../engine/blueprints/blueprintDocument";
import type {BlueprintValue, BlueprintValueType} from "../../engine/blueprints/blueprintValues";
import {GENERATED_INDENT} from "../generate/generatedModule";
import type {BlueprintImport} from "./blueprintCatalog";
import {COMPONENT_CLASS, COMPONENT_SCHEMA, VEC2, VEC3} from "./blueprintEngineNames";
import {BlueprintImports} from "./blueprintImports";
import {BlueprintNames} from "./blueprintNames";
import type {ModuleContext} from "./blueprintNodeDefinition";
import type {BlueprintScope} from "./blueprintScope";

export const STARTED_TAG_SUFFIX = "Started";
export const SYSTEM_SUFFIX = "System";
export const LOCAL_NAMES: readonly string[] = ["row", "wrote", "remaining", "input", "steps", "event", "action", "world"];

const VALUE_SEPARATOR = ", ";
const VECTOR_FACTORY = "alloc";

interface NamedText {
    readonly name: string;
    readonly lines: readonly string[];
}

export function vectorText(constructorName: string, values: readonly number[]): string {
    return `${constructorName}.${VECTOR_FACTORY}(${values.map(String).join(VALUE_SEPARATOR)})`;
}

function schemaMethod(type: BlueprintValueType): string {
    return type;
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

    public constructor(private readonly scope: BlueprintScope) {
        const name = scope.document.component.name;
        this.componentName = this.exactName(name);
        this.tagName = this.exactName(`${name}${STARTED_TAG_SUFFIX}`);
        this.systemName = this.exactName(`${name}${SYSTEM_SUFFIX}`);
        for (const local of LOCAL_NAMES) this.names.claim(local);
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
        const fields = document.variables.map(variable => `${GENERATED_INDENT}public ${variable.name} = ${this.initializerOf(variable)};`);
        return [
            `export class ${this.componentName} extends ${component} {`,
            ...(requires.length === 0 ? [] : [`${GENERATED_INDENT}public static readonly requires = [${requires.join(VALUE_SEPARATOR)}];`]),
            `${GENERATED_INDENT}public static readonly schema = ${schema}(${this.componentName}, ${JSON.stringify(this.componentName)})`,
            ...document.variables.map(variable => `${GENERATED_INDENT}${GENERATED_INDENT}.${schemaMethod(variable.type)}(${JSON.stringify(variable.name)})`),
            `${GENERATED_INDENT}${GENERATED_INDENT}.category(${JSON.stringify(document.component.category)})`,
            `${GENERATED_INDENT}${GENERATED_INDENT}.build();`,
            ...(fields.length === 0 ? [] : ["", ...fields]),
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

    private initializerOf(variable: BlueprintVariable): string {
        return this.valueText(variable.type, variable.default);
    }

    public valueText(type: BlueprintValueType, value: BlueprintValue): string {
        switch (type) {
            case "vec2":
                return vectorText(this.value(VEC2), value as readonly number[]);
            case "vec3":
                return vectorText(this.value(VEC3), value as readonly number[]);
            case "string":
                return JSON.stringify(value);
            default:
                return String(value);
        }
    }

    private exactName(name: string): string {
        const claimed = this.names.claim(name);
        if (claimed !== name) throw new Error(`the generated module could not name ${name}`);
        return claimed;
    }
}

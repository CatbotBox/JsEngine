import type {SchemaField, SchemaType} from "../../engine/scene/dataAssetSchemaTypes";
import {describeJson, isSceneJsonObject} from "../../engine/scene/sceneDocument";
import type {SceneJsonObject, SceneJsonValue} from "../../engine/scene/sceneDocument";
import {CliError} from "../cliArguments";
import type {ConfigDeclarations} from "./configDeclarations";
import type {ConfigTypes} from "./configTypes";
import {GENERATED_INDENT, GENERATED_LINE_BREAK} from "./generatedModule";

type NumberKind = "number" | "integer";

const UNDEFINED_VALUE = "undefined";
const HEX_COLOR = /^#([0-9a-fA-F]{6})$/;
const DEFAULT_TEXT_COLOR = "default";
const NON_FINITE_NUMBERS: Readonly<Record<string, string>> = {"NaN": "Number.NaN", "Infinity": "Number.POSITIVE_INFINITY", "-Infinity": "Number.NEGATIVE_INFINITY"};
const VECTOR_CONSTRUCTORS: Readonly<Record<string, {readonly name: string; readonly length: number}>> = {
    vec2: {name: "Vec2", length: 2},
    vec3: {name: "Vec3", length: 3},
    rotation: {name: "Vec4", length: 4},
};
const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

export function propertyKey(key: string): string {
    return IDENTIFIER.test(key) ? key : JSON.stringify(key);
}

export class ConfigValues {
    public constructor(private readonly path: string, private readonly declarations: ConfigDeclarations, private readonly types: ConfigTypes) {
    }

    public valueOf(type: SchemaType, value: SceneJsonValue, keyPath: string, indent: string): string {
        if (value === null && ("nullable" in type && type.nullable || type.kind === "asset")) return UNDEFINED_VALUE;
        switch (type.kind) {
            case "number":
            case "integer":
                return this.number(value, keyPath, type.kind);
            case "boolean":
                return typeof value === "boolean" ? String(value) : this.fail(keyPath, "true or false", value);
            case "string":
                return typeof value === "string" ? JSON.stringify(value) : this.fail(keyPath, "a string", value);
            case "textLines":
                return Array.isArray(value) && value.every(line => typeof line === "string") ? `[${value.map(line => JSON.stringify(line)).join(", ")}]` : this.fail(keyPath, "a list of strings", value);
            case "vec2":
            case "vec3":
            case "rotation":
                return this.vector(type.kind, value, keyPath);
            case "rgb":
                return this.hexColor(value, keyPath);
            case "textColor":
                return this.textColor(value, keyPath);
            case "enum": {
                const member = type.members.find(candidate => candidate.name === value);
                return member !== undefined ? `${this.declarations.nameOf(type)}.${member.name}` : this.fail(keyPath, `one of ${type.members.map(each => each.name).join(", ")}`, value);
            }
            case "asset":
                return UNDEFINED_VALUE;
            case "struct":
                return isSceneJsonObject(value) ? `Object.assign(new ${this.declarations.nameOf(type)}(), ${this.objectOf(type.fields, value, keyPath, indent)})` : this.fail(keyPath, "an object", value);
            case "list":
                return Array.isArray(value) ? this.list(type.element, value, keyPath, indent) : this.fail(keyPath, "a list", value);
        }
    }

    private fail(keyPath: string, expectation: string, value: SceneJsonValue): never {
        throw new CliError(`${this.path}: fields.${keyPath} must be ${expectation}, got ${describeJson(value)}`);
    }

    private objectOf(fields: readonly SchemaField[], values: SceneJsonObject, keyPath: string, indent: string): string {
        const inner = indent + GENERATED_INDENT;
        const lines = fields.map(field => `${inner}${propertyKey(field.key)}: ${this.valueOf(field, values[field.key], `${keyPath}.${field.key}`, inner)},`);
        return ["{", ...lines, `${indent}}`].join(GENERATED_LINE_BREAK);
    }

    private list(element: SchemaType, values: readonly SceneJsonValue[], keyPath: string, indent: string): string {
        if (values.length === 0) return "[]";
        const isNested = element.kind === "struct" || element.kind === "list";
        const inner = isNested ? indent + GENERATED_INDENT : indent;
        const items = values.map((value, index) => this.valueOf(element, value, `${keyPath}[${index}]`, inner));
        if (!isNested) return `[${items.join(", ")}]`;
        return ["[", ...items.map(item => `${inner}${item},`), `${indent}]`].join(GENERATED_LINE_BREAK);
    }

    private number(value: SceneJsonValue, keyPath: string, kind: NumberKind): string {
        const isInteger = kind === "integer";
        if (typeof value === "number" && (!isInteger || Number.isSafeInteger(value))) return String(value);
        const nonFinite = !isInteger && typeof value === "string" ? NON_FINITE_NUMBERS[value] : undefined;
        return nonFinite ?? this.fail(keyPath, isInteger ? "a whole number" : "a number", value);
    }

    private vector(kind: string, value: SceneJsonValue, keyPath: string): string {
        const {name, length} = VECTOR_CONSTRUCTORS[kind];
        if (!Array.isArray(value) || value.length !== length) return this.fail(keyPath, `a list of ${length} numbers`, value);
        return `${this.types.use(name)}.alloc(${value.map((each, index) => this.number(each, `${keyPath}[${index}]`, "number")).join(", ")})`;
    }

    private hexColor(value: SceneJsonValue, keyPath: string): string {
        const hex = typeof value === "string" ? HEX_COLOR.exec(value) : null;
        return hex !== null ? `0x${hex[1].toLowerCase()}` : this.fail(keyPath, "a \"#rrggbb\" colour", value);
    }

    private textColor(value: SceneJsonValue, keyPath: string): string {
        const textColor = this.types.use("TextColor");
        if (value === DEFAULT_TEXT_COLOR) return `${textColor}.DEFAULT`;
        if (isSceneJsonObject(value) && typeof value.palette === "number") return `${textColor}.palette(${value.palette})`;
        return `${textColor}.packedRgb(${this.hexColor(value, keyPath)})`;
    }
}

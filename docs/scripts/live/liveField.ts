import type {ComponentSchema, ComponentSchemaRegistry, EnumMember, FieldSchema, NumberFieldOptions, ResourceSchema} from "@jsengine/engine/scene";
import {parsedHexColor} from "@jsengine/engine/ui";
import type {LiveName} from "../text/exampleMarker";

export type SettableValue = number | boolean | string;

export type SettableKind =
    | {readonly kind: "number", readonly isWhole: boolean, readonly options: NumberFieldOptions | undefined}
    | {readonly kind: "boolean"}
    | {readonly kind: "colour"}
    | {readonly kind: "enum", readonly members: readonly EnumMember[]};

type Parts = Record<string, unknown>;

const NUMBER_PART: SettableKind = {kind: "number", isWhole: false, options: undefined};
const FLOAT32_DIGITS = 7;
const BOOLEANS: ReadonlyMap<string, boolean> = new Map([["true", true], ["false", false]]);
const VECTOR_KINDS: readonly string[] = ["vec2", "vec3", "rotation"];

export interface LiveField {
    readonly component: ComponentSchema | undefined;
    readonly resource: ResourceSchema | undefined;
    readonly path: readonly string[];
    readonly settable: SettableKind;
}

function settableOf(fields: readonly FieldSchema[], [key, ...inner]: readonly string[]): SettableKind | undefined {
    const field = fields.find(known => known.key === key);
    if (field === undefined) return undefined;
    if (inner.length > 0) {
        if (field.kind === "struct") return settableOf(field.fields, inner);
        return VECTOR_KINDS.includes(field.kind) && inner.length === 1 ? NUMBER_PART : undefined;
    }
    if (field.kind === "number" || field.kind === "integer") return {kind: "number", isWhole: field.kind === "integer", options: field.options};
    if (field.kind === "enum") return {kind: "enum", members: field.members};
    if (field.kind === "rgb") return {kind: "colour"};
    return field.kind === "boolean" ? {kind: "boolean"} : undefined;
}

export function liveFieldOf(registry: ComponentSchemaRegistry, {owner, path}: LiveName): LiveField | undefined {
    const component = registry.byName(owner), resource = component === undefined ? registry.resourceByName(owner) : undefined;
    const settable = settableOf(component?.fields ?? resource?.fields ?? [], path);
    return settable === undefined ? undefined : {component, resource, path, settable};
}

export function writtenSetting(settable: SettableKind, text: string): SettableValue | undefined {
    if (settable.kind === "enum") return settable.members.find(({name}) => name === text)?.value;
    if (settable.kind === "boolean") return BOOLEANS.get(text);
    const number = settable.kind === "colour" ? parsedHexColor(text) ?? Number(text) : Number(text);
    return Number.isFinite(number) ? number : undefined;
}

export function readSetting(owner: object, path: readonly string[]): SettableValue | undefined {
    const value = path.reduce<unknown>((part, key) => (part as Parts | undefined)?.[key], owner);
    if (typeof value === "number") return Number.isInteger(value) ? value : Number(value.toPrecision(FLOAT32_DIGITS));
    return typeof value === "boolean" || typeof value === "string" ? value : undefined;
}

function copyOf(value: object): object {
    return ArrayBuffer.isView(value) ? (value as Float32Array).slice() : Object.assign(Object.create(Object.getPrototypeOf(value) as object) as object, value);
}

function isSame(held: unknown, value: SettableValue): boolean {
    return held === value || typeof held === "number" && typeof value === "number" && Math.fround(held) === Math.fround(value);
}

export function holdsSetting(owner: object, path: readonly string[], value: SettableValue): boolean {
    let part: unknown = owner;
    for (const key of path) part = (part as Parts | undefined)?.[key];
    return isSame(part, value);
}

export function writeSetting(owner: object, [key, ...inner]: readonly string[], value: SettableValue): boolean {
    const part = owner as Parts;
    if (inner.length === 0) {
        if (isSame(part[key], value)) return false;
        part[key] = value;
        return true;
    }
    const changed = part[key];
    if (typeof changed !== "object" || changed === null || readSetting(changed, inner) === undefined) return false;
    const copy = copyOf(changed);
    if (!writeSetting(copy, inner, value)) return false;
    part[key] = copy;
    return true;
}

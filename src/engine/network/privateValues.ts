import type {FieldSchema, FieldType, StructFieldType} from "../scene/fieldSchema";
import {MalformedNetworkMessageError} from "./malformedNetworkMessageError";

export type PlainValue = null | boolean | number | string | PlainValue[] | {[key: string]: PlainValue};
type PlainRecord = {[key: string]: PlainValue};
type LiveRecord = Record<string, unknown>;

interface ListChange {
    readonly length: number;
    readonly at: PlainRecord;
}

export const UNCHANGED = undefined;

const PRIVATE_KINDS_TEXT = "boolean, number, integer, string, enum, and lists and structs of them";
const LENGTH_KEY = "length";
const ELEMENTS_KEY = "at";

export function requirePrivateType(type: FieldType, place: string): void {
    switch (type.kind) {
        case "boolean":
        case "number":
        case "integer":
        case "string":
        case "enum":
            return;
        case "list":
            requirePrivateType(type.element, `${place}[]`);
            return;
        case "struct":
            if (type.nullable === true) break;
            for (const field of type.fields) requirePrivateType(field, `${place}.${field.key}`);
            return;
    }
    throw new Error(`${place} of kind "${type.kind}" cannot be private state (possible are ${PRIVATE_KINDS_TEXT})`);
}

export function privateTypeText(type: FieldType): string {
    if (type.kind === "list") return `[${privateTypeText(type.element)}]`;
    if (type.kind === "struct") return `{${privateFieldsText(type.fields)}}`;
    if (type.kind === "enum") return `enum=${type.members.map(member => String(member.value)).join("/")}`;
    return type.kind;
}

export function privateFieldsText(fields: readonly FieldSchema[]): string {
    return fields.map(field => `${field.key}:${privateTypeText(field)}`).join(";");
}

function isSame(a: unknown, b: unknown): boolean {
    return a === b || Object.is(a, b);
}

function plainScalar(value: unknown, place: string): PlainValue {
    if (value === undefined || value === null) return null;
    if (typeof value === "number" && !Number.isFinite(value)) throw new Error(`${place} is ${value}, which cannot be sent as private state`);
    return value as PlainValue;
}

export function plainOf(type: FieldType, value: unknown, place: string): PlainValue {
    if (type.kind === "list") return (value as readonly unknown[]).map((element, index) => plainOf(type.element, element, `${place}[${index}]`));
    if (type.kind === "struct") return plainRecordOf(type.fields, value as LiveRecord, place);
    return plainScalar(value, place);
}

export function plainRecordOf(fields: readonly FieldSchema[], record: LiveRecord, place: string): PlainRecord {
    const plain: PlainRecord = {};
    for (const field of fields) plain[field.key] = plainOf(field, record[field.key], `${place}.${field.key}`);
    return plain;
}

export function takeRecordChange(fields: readonly FieldSchema[], record: LiveRecord, known: PlainRecord, place: string): PlainRecord | undefined {
    let changed: PlainRecord | undefined = UNCHANGED;
    for (let f = 0; f < fields.length; f++) {
        const field = fields[f], key = field.key, change = takeChange(field, record[key], known, key, place);
        if (change === UNCHANGED) continue;
        changed ??= {};
        changed[key] = change;
    }
    return changed;
}

function takeChange(type: FieldType, value: unknown, holder: PlainRecord | PlainValue[], key: string | number, place: string): PlainValue | undefined {
    const holding = holder as PlainRecord, known = holding[key];
    if (type.kind === "struct") return takeRecordChange(type.fields, value as LiveRecord, known as PlainRecord, `${place}.${key}`);
    if (type.kind === "list") return takeListChange(type.element, value as readonly unknown[], known as PlainValue[], `${place}.${key}`);
    if (isSame(value ?? null, known)) return UNCHANGED;
    return holding[key] = plainScalar(value, `${place}.${key}`);
}

function takeListChange(element: FieldType, list: readonly unknown[], known: PlainValue[], place: string): PlainValue | undefined {
    const knownLength = known.length;
    let at: PlainRecord | undefined;
    if (list.length < knownLength) known.length = list.length;
    for (let i = 0; i < list.length; i++) {
        const change = i < knownLength ? takeChange(element, list[i], known, i, place) : known[i] = plainOf(element, list[i], `${place}[${i}]`);
        if (change === UNCHANGED) continue;
        at ??= {};
        at[i] = i < knownLength ? change : plainOf(element, list[i], place);
    }
    if (at === undefined && list.length === knownLength) return UNCHANGED;
    return {[LENGTH_KEY]: list.length, [ELEMENTS_KEY]: at ?? {}};
}

function malformed(place: string): MalformedNetworkMessageError {
    return new MalformedNetworkMessageError(`private state does not fit ${place}`);
}

function recordIn(value: PlainValue | undefined, place: string): PlainRecord {
    if (typeof value !== "object" || value === null || Array.isArray(value)) throw malformed(place);
    return value;
}

function liveScalar(type: FieldType, value: PlainValue | undefined, place: string): unknown {
    const isNullable = (type.kind === "number" || type.kind === "integer" || type.kind === "string") && type.nullable === true;
    const fits = value === null ? isNullable
        : type.kind === "boolean" ? typeof value === "boolean"
            : type.kind === "string" ? typeof value === "string"
                : type.kind === "enum" ? type.members.some(member => member.value === value)
                    : typeof value === "number" && (type.kind !== "integer" || Number.isInteger(value));
    if (!fits) throw malformed(place);
    return value;
}

function newStruct(type: StructFieldType): LiveRecord {
    return (type.create?.() ?? {}) as LiveRecord;
}

function liveOf(type: FieldType, value: PlainValue | undefined, place: string): unknown {
    if (type.kind === "list") {
        if (!Array.isArray(value)) throw malformed(place);
        return value.map((element, index) => liveOf(type.element, element, `${place}[${index}]`));
    }
    if (type.kind !== "struct") return liveScalar(type, value, place);
    const live = newStruct(type);
    writeWholeRecord(type.fields, value, live, place);
    return live;
}

export function writeWholeRecord(fields: readonly FieldSchema[], value: PlainValue | undefined, live: object, place: string): void {
    const record = recordIn(value, place);
    for (const field of fields) (live as LiveRecord)[field.key] = liveOf(field, record[field.key], `${place}.${field.key}`);
}

export function writeRecordChange(fields: readonly FieldSchema[], change: PlainValue | undefined, live: object, place: string): void {
    const record = recordIn(change, place);
    for (const field of fields) {
        if (Object.hasOwn(record, field.key)) (live as LiveRecord)[field.key] = changedLive(field, record[field.key], (live as LiveRecord)[field.key], `${place}.${field.key}`);
    }
}

function changedLive(type: FieldType, change: PlainValue, live: unknown, place: string): unknown {
    if (type.kind === "list") return changedList(type.element, recordIn(change, place) as unknown as ListChange, live as readonly unknown[], place);
    if (type.kind !== "struct") return liveScalar(type, change, place);
    const changed = Object.assign(newStruct(type), live);
    writeRecordChange(type.fields, change, changed, place);
    return changed;
}

function changedList(element: FieldType, {length, at}: ListChange, live: readonly unknown[], place: string): unknown[] {
    if (!Number.isInteger(length) || length < 0) throw malformed(place);
    const changes = recordIn(at, place), list = live.slice(0, length);
    for (const [written, change] of Object.entries(changes)) {
        const index = Number(written);
        if (!Number.isInteger(index) || index < 0 || index >= length || index > list.length) throw malformed(place);
        if (index < list.length) list[index] = changedLive(element, change, list[index], `${place}[${index}]`);
        else list.push(liveOf(element, change, `${place}[${index}]`));
    }
    if (list.length !== length) throw malformed(place);
    return list;
}

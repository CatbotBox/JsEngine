import type {Component} from "../core/component";
import {ComponentType} from "../core/componentType";
import type {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import type {ComponentSchema, EnumValue, FieldKind, FieldSchema, ReplicatedFieldOptions} from "../scene/fieldSchema";
import {LocalPosition} from "../translation/localPosition";
import {isInputCommandSchema} from "./inputCommand";

export const ReplicatedFieldEncoding = {
    Float32: 0,
    QuantizedVarint: 1,
    ZigzagVarint: 2,
    Boolean: 3,
    EnumIndex: 4,
    Rgb: 5,
    TextColor: 6,
} as const;

export type ReplicatedFieldEncoding = typeof ReplicatedFieldEncoding[keyof typeof ReplicatedFieldEncoding];

export const ReplicatedSlotBlend = {
    Hold: 0,
    Lerp: 1,
    NormalizedLerp: 2,
} as const;

export type ReplicatedSlotBlend = typeof ReplicatedSlotBlend[keyof typeof ReplicatedSlotBlend];

export const NO_QUANTIZE_STEP = 0;

export interface ReplicatedFieldLayout {
    readonly key: string;
    readonly kind: FieldKind;
    readonly encoding: ReplicatedFieldEncoding;
    readonly blend: ReplicatedSlotBlend;
    readonly isVector: boolean;
    readonly slotOffset: number;
    readonly slotCount: number;
    readonly quantizeStep: number;
    readonly interpolate: boolean;
    readonly enumValues: readonly EnumValue[];
    readonly enumIndexByValue: ReadonlyMap<EnumValue, number>;
}

export interface ReplicatedComponentLayout {
    readonly index: number;
    readonly schema: ComponentSchema;
    readonly type: ComponentType<Component>;
    readonly fields: readonly ReplicatedFieldLayout[];
    readonly slotOffset: number;
    readonly slotCount: number;
}

const SCALAR_SLOTS = 1;
const VEC2_SLOTS = 2;
const VEC3_SLOTS = 3;
const ROTATION_SLOTS = 4;
const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const COMPONENT_SEPARATOR = "|";
const FIELD_SEPARATOR = ";";
const ENUM_MEMBER_SEPARATOR = ",";
const NO_ENUM_VALUES: readonly EnumValue[] = [];
const REPLICABLE_KINDS_TEXT = "number, integer, boolean, enum, vec2, vec3, rotation, rgb, textColor";
const NUMBER_LIKE_KINDS_TEXT = "number, vec2, vec3, rotation";
const POSITION_FIELD_KEY = "xyz";

interface ReplicatedField {
    readonly quantizeStep: number;
    readonly interpolate: boolean;
}

function isReplicableKind(kind: FieldKind): boolean {
    switch (kind) {
        case "number":
        case "integer":
        case "boolean":
        case "enum":
        case "vec2":
        case "vec3":
        case "rotation":
        case "rgb":
        case "textColor":
            return true;
        default:
            return false;
    }
}

function isNumberLikeKind(kind: FieldKind): boolean {
    switch (kind) {
        case "number":
        case "vec2":
        case "vec3":
        case "rotation":
            return true;
        default:
            return false;
    }
}

function isNullableField(field: FieldSchema): boolean {
    return (field as {readonly nullable?: boolean}).nullable === true;
}

function replicatedFieldOf(schema: ComponentSchema, field: FieldSchema, options: ReplicatedFieldOptions): ReplicatedField {
    const described = `Component schema "${schema.name}": field "${field.key}" of kind "${field.kind}"`;
    if (!isReplicableKind(field.kind)) throw new Error(`${described} cannot be replicated (replicable kinds: ${REPLICABLE_KINDS_TEXT})`);
    if (isNullableField(field)) throw new Error(`${described} is nullable and cannot be replicated`);
    const {quantizeStep, interpolate} = options;
    if (quantizeStep !== undefined) {
        if (!isNumberLikeKind(field.kind)) throw new Error(`${described} cannot take quantizeStep (only ${NUMBER_LIKE_KINDS_TEXT})`);
        if (typeof quantizeStep !== "number" || !Number.isFinite(quantizeStep) || quantizeStep <= 0) {
            throw new Error(`${described} needs a quantizeStep above 0, got ${String(quantizeStep)}`);
        }
    }
    if (interpolate !== undefined && typeof interpolate !== "boolean") throw new Error(`${described} needs interpolate to be a boolean, got ${String(interpolate)}`);
    if (interpolate === true && !isNumberLikeKind(field.kind)) throw new Error(`${described} cannot interpolate (only ${NUMBER_LIKE_KINDS_TEXT})`);
    return {quantizeStep: quantizeStep ?? NO_QUANTIZE_STEP, interpolate: interpolate === true};
}

function slotCountOf(kind: FieldKind): number {
    switch (kind) {
        case "vec2":
            return VEC2_SLOTS;
        case "vec3":
            return VEC3_SLOTS;
        case "rotation":
            return ROTATION_SLOTS;
        default:
            return SCALAR_SLOTS;
    }
}

function isVectorKind(kind: FieldKind): boolean {
    return kind === "vec2" || kind === "vec3" || kind === "rotation";
}

function encodingOf(field: FieldSchema, replicated: ReplicatedField): ReplicatedFieldEncoding {
    switch (field.kind) {
        case "number":
        case "vec2":
        case "vec3":
        case "rotation":
            return replicated.quantizeStep === NO_QUANTIZE_STEP ? ReplicatedFieldEncoding.Float32 : ReplicatedFieldEncoding.QuantizedVarint;
        case "integer":
            return ReplicatedFieldEncoding.ZigzagVarint;
        case "boolean":
            return ReplicatedFieldEncoding.Boolean;
        case "enum":
            return ReplicatedFieldEncoding.EnumIndex;
        case "rgb":
            return ReplicatedFieldEncoding.Rgb;
        case "textColor":
            return ReplicatedFieldEncoding.TextColor;
        default:
            throw new Error(`replication layout: field "${field.key}" of kind "${field.kind}" cannot be replicated`);
    }
}

function blendOf(field: FieldSchema, replicated: ReplicatedField): ReplicatedSlotBlend {
    if (!replicated.interpolate) return ReplicatedSlotBlend.Hold;
    return field.kind === "rotation" ? ReplicatedSlotBlend.NormalizedLerp : ReplicatedSlotBlend.Lerp;
}

function enumValuesOf(field: FieldSchema): readonly EnumValue[] {
    return field.kind === "enum" ? field.members.map(member => member.value) : NO_ENUM_VALUES;
}

function enumIndicesOf(values: readonly EnumValue[]): ReadonlyMap<EnumValue, number> {
    const indices = new Map<EnumValue, number>();
    for (let index = 0; index < values.length; index++) indices.set(values[index], index);
    return indices;
}

function fieldLayoutOf(field: FieldSchema, replicated: ReplicatedField, slotOffset: number): ReplicatedFieldLayout {
    const enumValues = enumValuesOf(field);
    return Object.freeze({
        key: field.key,
        kind: field.kind,
        encoding: encodingOf(field, replicated),
        blend: blendOf(field, replicated),
        isVector: isVectorKind(field.kind),
        slotOffset,
        slotCount: slotCountOf(field.kind),
        quantizeStep: replicated.quantizeStep,
        interpolate: replicated.interpolate,
        enumValues,
        enumIndexByValue: enumIndicesOf(enumValues),
    });
}

interface ReplicatedSchema {
    readonly schema: ComponentSchema;
    readonly fields: readonly FieldSchema[];
    readonly replicated: readonly ReplicatedField[];
}

function isReplicatedPosition(schema: ComponentSchema, field: FieldSchema): boolean {
    return schema.ctor === LocalPosition && field.key === POSITION_FIELD_KEY;
}

function replicatedOptionsOf(schema: ComponentSchema, field: FieldSchema, options: ReplicatedFieldOptions, positionQuantizeStep: number): ReplicatedFieldOptions {
    if (positionQuantizeStep === NO_QUANTIZE_STEP || !isReplicatedPosition(schema, field)) return options;
    return {...options, quantizeStep: positionQuantizeStep};
}

function requirePositionQuantizeStep(step: number): number {
    if (step === NO_QUANTIZE_STEP || (Number.isFinite(step) && step > 0)) return step;
    throw new Error(`NetworkSettings.positionQuantizeStep must be 0 (exact f32) or a positive number of units, got ${String(step)}`);
}

function replicatedSchemaOf(schema: ComponentSchema, positionQuantizeStep: number): ReplicatedSchema {
    const fields: FieldSchema[] = [];
    const replicated: ReplicatedField[] = [];
    for (const field of schema.fields) {
        if (field.replicated === undefined) continue;
        fields.push(field);
        replicated.push(replicatedFieldOf(schema, field, replicatedOptionsOf(schema, field, field.replicated, positionQuantizeStep)));
    }
    return {schema, fields, replicated};
}

function componentLayoutOf({schema, fields, replicated}: ReplicatedSchema, index: number, slotOffset: number): ReplicatedComponentLayout {
    const layouts: ReplicatedFieldLayout[] = [];
    let slotCount = 0;
    for (let i = 0; i < fields.length; i++) {
        const layout = fieldLayoutOf(fields[i], replicated[i], slotCount);
        layouts.push(layout);
        slotCount += layout.slotCount;
    }
    return Object.freeze({index, schema, type: ComponentType.of(schema.ctor), fields: Object.freeze(layouts), slotOffset, slotCount});
}

function componentLayoutsOf(replicated: readonly ReplicatedSchema[]): readonly ReplicatedComponentLayout[] {
    const components: ReplicatedComponentLayout[] = [];
    let slotOffset = 0;
    for (let index = 0; index < replicated.length; index++) {
        const component = componentLayoutOf(replicated[index], index, slotOffset);
        components.push(component);
        slotOffset += component.slotCount;
    }
    return Object.freeze(components);
}

function hasReplicatedFields(schema: ComponentSchema): boolean {
    return schema.fields.some(field => field.replicated !== undefined);
}

function compareSchemaNames(a: ComponentSchema, b: ComponentSchema): number {
    if (a.name < b.name) return -1;
    return a.name > b.name ? 1 : 0;
}

function canonicalFieldText(field: FieldSchema, replicated: ReplicatedField): string {
    const members = field.kind === "enum" ? `=${field.members.map(member => member.name).join(ENUM_MEMBER_SEPARATOR)}` : "";
    const step = replicated.quantizeStep === NO_QUANTIZE_STEP ? "" : `@${replicated.quantizeStep}`;
    const interpolated = replicated.interpolate ? "~" : "";
    return `${field.key}:${field.kind}${members}${step}${interpolated}`;
}

function canonicalComponentText({schema, fields, replicated}: ReplicatedSchema): string {
    const texts: string[] = [];
    for (let i = 0; i < fields.length; i++) texts.push(canonicalFieldText(fields[i], replicated[i]));
    return `${schema.name}(${texts.join(FIELD_SEPARATOR)})`;
}

export function fnv1a32(bytes: Uint8Array): number {
    let hash = FNV_OFFSET_BASIS;
    for (let i = 0; i < bytes.length; i++) hash = Math.imul(hash ^ bytes[i], FNV_PRIME) >>> 0;
    return hash;
}

export class ReplicationLayout {
    public readonly components: readonly ReplicatedComponentLayout[];
    public readonly slotCount: number;
    public readonly positionQuantizeStep: number;
    public readonly canonicalText: string;
    public readonly hash: number;
    private readonly byTypeId = new Map<number, ReplicatedComponentLayout>();

    public constructor(schemas: readonly ComponentSchema[], positionQuantizeStep: number = NO_QUANTIZE_STEP) {
        this.positionQuantizeStep = requirePositionQuantizeStep(positionQuantizeStep);
        const replicated = schemas.filter(hasReplicatedFields).sort(compareSchemaNames).map(schema => replicatedSchemaOf(schema, positionQuantizeStep));
        this.components = componentLayoutsOf(replicated);
        let slotCount = 0;
        for (const component of this.components) {
            this.byTypeId.set(component.type.id, component);
            slotCount += component.slotCount;
        }
        this.slotCount = slotCount;
        this.canonicalText = replicated.map(canonicalComponentText).join(COMPONENT_SEPARATOR);
        this.hash = fnv1a32(new TextEncoder().encode(this.canonicalText));
    }

    public componentOf(type: ComponentType<Component>): ReplicatedComponentLayout | undefined {
        return this.byTypeId.get(type.id);
    }

    public componentAt(index: number): ReplicatedComponentLayout | undefined {
        return this.components[index];
    }
}

function isSnapshotSchema(schema: ComponentSchema): boolean {
    return !isInputCommandSchema(schema);
}

export function replicationLayoutOf(registry: ComponentSchemaRegistry | undefined, positionQuantizeStep: number = NO_QUANTIZE_STEP): ReplicationLayout {
    return new ReplicationLayout(registry?.schemas.filter(isSnapshotSchema) ?? [], positionQuantizeStep);
}

export class ReplicationLayoutCache {
    private registry: ComponentSchemaRegistry | undefined;
    private schemaCount = 0;
    private positionQuantizeStep = NO_QUANTIZE_STEP;
    private layout: ReplicationLayout | undefined;

    public layoutFor(registry: ComponentSchemaRegistry | undefined, positionQuantizeStep: number = NO_QUANTIZE_STEP): ReplicationLayout {
        const schemaCount = registry?.schemas.length ?? 0;
        const cached = this.layout;
        const unchanged = registry === this.registry && schemaCount === this.schemaCount && positionQuantizeStep === this.positionQuantizeStep;
        if (cached !== undefined && unchanged) return cached;
        const layout = replicationLayoutOf(registry, positionQuantizeStep);
        this.registry = registry;
        this.schemaCount = schemaCount;
        this.positionQuantizeStep = positionQuantizeStep;
        this.layout = layout;
        return layout;
    }
}

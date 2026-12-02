import type {ComponentSchema, EnumValue, FieldKind, FieldSchema, ReplicatedFieldOptions} from "../scene/fieldSchema";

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

const SCALAR_SLOTS = 1;
const VEC2_SLOTS = 2;
const VEC3_SLOTS = 3;
const ROTATION_SLOTS = 4;
const NO_ENUM_VALUES: readonly EnumValue[] = [];
const REPLICABLE_KINDS_TEXT = "number, integer, boolean, enum, vec2, vec3, rotation, rgb, textColor";
const NUMBER_LIKE_KINDS_TEXT = "number, vec2, vec3, rotation";

export interface ReplicatedField {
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

export function replicatedFieldOf(schema: ComponentSchema, field: FieldSchema, options: ReplicatedFieldOptions): ReplicatedField {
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

export function fieldLayoutOf(field: FieldSchema, replicated: ReplicatedField, slotOffset: number): ReplicatedFieldLayout {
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

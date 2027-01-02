import type {Component} from "../core/component";
import {ComponentType} from "../core/componentType";
import type {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import type {ComponentSchema, FieldSchema, ReplicatedFieldOptions} from "../scene/fieldSchema";
import {LocalPosition} from "../translation/localPosition";
import {fnv1a32} from "./fnv1a32";
import {isInputCommandSchema} from "./inputCommand";
import {isPrivateSchema} from "./privateComponent";
import {privateComponentsOf, privateLayoutText} from "./privateLayout";
import type {PrivateComponentLayout} from "./privateLayout";
import {fieldLayoutOf, NO_QUANTIZE_STEP, replicatedFieldOf} from "./replicatedFieldLayout";
import type {ReplicatedField, ReplicatedFieldLayout} from "./replicatedFieldLayout";

export interface ReplicatedComponentLayout {
    readonly index: number;
    readonly schema: ComponentSchema;
    readonly type: ComponentType<Component>;
    readonly fields: readonly ReplicatedFieldLayout[];
    readonly slotOffset: number;
    readonly slotCount: number;
}

const COMPONENT_SEPARATOR = "|";
const PRIVATE_SEPARATOR = "|private|";
const NO_SCHEMAS: readonly ComponentSchema[] = [];
const FIELD_SEPARATOR = ";";
const ENUM_MEMBER_SEPARATOR = ",";
const POSITION_FIELD_KEY = "xyz";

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

export class ReplicationLayout {
    public readonly components: readonly ReplicatedComponentLayout[];
    public readonly slotCount: number;
    public readonly positionQuantizeStep: number;
    public readonly canonicalText: string;
    public readonly hash: number;
    public readonly privateComponents: readonly PrivateComponentLayout[];
    private readonly byTypeId = new Map<number, ReplicatedComponentLayout>();

    public constructor(schemas: readonly ComponentSchema[], positionQuantizeStep: number = NO_QUANTIZE_STEP, privateSchemas: readonly ComponentSchema[] = NO_SCHEMAS) {
        this.privateComponents = privateComponentsOf(privateSchemas);
        this.positionQuantizeStep = requirePositionQuantizeStep(positionQuantizeStep);
        const replicated = schemas.filter(hasReplicatedFields).sort(compareSchemaNames).map(schema => replicatedSchemaOf(schema, positionQuantizeStep));
        this.components = componentLayoutsOf(replicated);
        let slotCount = 0;
        for (const component of this.components) {
            this.byTypeId.set(component.type.id, component);
            slotCount += component.slotCount;
        }
        this.slotCount = slotCount;
        const sharedText = replicated.map(canonicalComponentText).join(COMPONENT_SEPARATOR);
        this.canonicalText = this.privateComponents.length === 0 ? sharedText : `${sharedText}${PRIVATE_SEPARATOR}${privateLayoutText(this.privateComponents)}`;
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
    return !isInputCommandSchema(schema) && !isPrivateSchema(schema);
}

export function replicationLayoutOf(registry: ComponentSchemaRegistry | undefined, positionQuantizeStep: number = NO_QUANTIZE_STEP): ReplicationLayout {
    const schemas = registry?.schemas ?? NO_SCHEMAS;
    return new ReplicationLayout(schemas.filter(isSnapshotSchema), positionQuantizeStep, schemas.filter(isPrivateSchema));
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

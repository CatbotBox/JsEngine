import type {Component, ComponentCtor} from "../../engine/core";
import {ComponentType} from "../../engine/core/componentType";
import {ReadonlyVec3, ReadonlyVec4, Vec, Vec16, Vec3, Vec4} from "../../engine/math/types/vec";
import {decodeFieldValue, encodeFieldValue} from "../../engine/scene";
import type {ComponentSchema, ComponentSchemaRegistry, FieldDecodeContext, FieldEncodeContext, SceneDocument, SceneEntityRecord, SceneFieldValues} from "../../engine/scene";
import {LocalPosition} from "../../engine/translation/localPosition";
import {LocalRotation} from "../../engine/translation/localRotation";
import {LocalScale} from "../../engine/translation/localScale";
import {LocalToWorld} from "../../engine/translation/localToWorld";
import {withComponentInRegistryOrder} from "./sceneComponentOrder";
import {parentIdOf} from "./sceneEntities";

function identityRotation(): Vec4 {
    return Vec4.alloc(0, 0, 0, 1);
}

function unitScale(): Vec3 {
    return Vec3.alloc(1, 1, 1);
}

const IDENTITY_ROTATION: ReadonlyVec4 = identityRotation();
const UNIT_SCALE: ReadonlyVec3 = unitScale();
const DECOMPOSITION_TOLERANCE = 1e-5;
const VECTOR_FIELD = 0;

function ignore(): void {
}

interface TransformSchemas {
    readonly position: ComponentSchema;
    readonly rotation: ComponentSchema;
    readonly scale: ComponentSchema;
}

function isNear(a: number, b: number): boolean {
    return Math.abs(a - b) <= DECOMPOSITION_TOLERANCE;
}

function nearlyEqual(a: ReadonlyVec4 | ReadonlyVec3, b: ReadonlyVec4 | ReadonlyVec3): boolean {
    const left = Vec.toArray(a), right = Vec.toArray(b);
    return left.length === right.length && left.every((value, index) => isNear(value, right[index]));
}

export class SceneTransforms {
    private readonly decoding: FieldDecodeContext;
    private readonly encoding: FieldEncodeContext;
    private readonly schemas: TransformSchemas | undefined;

    public constructor(private readonly registry: ComponentSchemaRegistry) {
        this.decoding = {entityOf: () => undefined, reportDanglingEntity: ignore, fieldTypes: registry};
        this.encoding = {sceneIdOf: () => undefined, reportDanglingEntity: ignore, reportUnsavedAsset: ignore, fieldTypes: registry};
        const position = this.schemaOf(LocalPosition), rotation = this.schemaOf(LocalRotation), scale = this.schemaOf(LocalScale);
        this.schemas = position === undefined || rotation === undefined || scale === undefined ? undefined : {position, rotation, scale};
    }

    public worldMatrixOf(document: SceneDocument, id: number, visited: Set<number> = new Set()): Vec16 {
        const record = document.entities.find(entity => entity.id === id);
        visited.add(id);
        if (record === undefined || this.schemas === undefined) return LocalToWorld.identity();
        const position = this.vectorOf(record, this.schemas.position);
        if (position === undefined) return LocalToWorld.identity();
        const rotation = this.vectorOf(record, this.schemas.rotation) ?? IDENTITY_ROTATION;
        const scale = this.vectorOf(record, this.schemas.scale) ?? UNIT_SCALE;
        const out = LocalToWorld.fromTRS(Vec16.alloc(), position as ReadonlyVec3, rotation as ReadonlyVec4, scale as ReadonlyVec3);
        const parentId = parentIdOf(record);
        if (parentId === undefined || visited.has(parentId) || !document.entities.some(entity => entity.id === parentId)) return out;
        return LocalToWorld.mul(this.worldMatrixOf(document, parentId, visited), out, out);
    }

    public withLocals(record: SceneEntityRecord, local: Vec16): SceneEntityRecord {
        const schemas = this.schemas;
        if (schemas === undefined || record.components[schemas.position.name] === undefined) return record;
        const decomposed = new LocalToWorld();
        decomposed.matrix = local;
        let components = withComponentInRegistryOrder(this.registry, record.components, schemas.position.name,
            this.valuesOf(schemas.position, Vec3.alloc(Vec.x(decomposed.position), Vec.y(decomposed.position), Vec.z(decomposed.position))));
        const rotation = decomposed.rotationInto(Vec4.alloc());
        if (record.components[schemas.rotation.name] !== undefined) {
            components = withComponentInRegistryOrder(this.registry, components, schemas.rotation.name, this.valuesOf(schemas.rotation, nearlyEqual(rotation, IDENTITY_ROTATION) ? identityRotation() : rotation));
        } else if (!nearlyEqual(rotation, IDENTITY_ROTATION)) {
            components = withComponentInRegistryOrder(this.registry, components, schemas.rotation.name, this.valuesOf(schemas.rotation, rotation));
        }
        const scale = decomposed.decomposeScaleInto(Vec3.alloc());
        if (record.components[schemas.scale.name] !== undefined) {
            components = withComponentInRegistryOrder(this.registry, components, schemas.scale.name, this.valuesOf(schemas.scale, nearlyEqual(scale, UNIT_SCALE) ? unitScale() : scale));
        } else if (!nearlyEqual(scale, UNIT_SCALE)) {
            components = withComponentInRegistryOrder(this.registry, components, schemas.scale.name, this.valuesOf(schemas.scale, scale));
        }
        return {...record, components};
    }

    private schemaOf(ctor: ComponentCtor<Component>): ComponentSchema | undefined {
        return this.registry.byType(ComponentType.of(ctor));
    }

    private vectorOf(record: SceneEntityRecord, schema: ComponentSchema): unknown {
        const values = record.components[schema.name];
        const field = schema.fields[VECTOR_FIELD];
        const json = values?.[field.key];
        return json === undefined ? undefined : decodeFieldValue(field, json, this.decoding, `${schema.name}.${field.key}`);
    }

    private valuesOf(schema: ComponentSchema, vector: unknown): SceneFieldValues {
        const field = schema.fields[VECTOR_FIELD];
        return {[field.key]: encodeFieldValue(field, vector, this.encoding, `${schema.name}.${field.key}`)};
    }
}

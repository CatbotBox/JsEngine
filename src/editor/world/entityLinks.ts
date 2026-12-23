import {NULL_ENTITY} from "../../engine/core/entity";
import type {Component, Entity, World} from "../../engine/core";
import type {AnyCT} from "../../engine/util/tokenUtils";
import {Parent} from "../../engine/translation/parent";
import {encodeFieldValue} from "../../engine/scene/fieldValueCodec";
import type {FieldEncodeContext} from "../../engine/scene/fieldValueCodec";
import {sceneRowsInCreationOrder} from "../../engine/scene/sceneEntityRows";
import {hasEntityFields, isEntityField, refersToEntities} from "../../engine/scene";
import type {ComponentSchema, ComponentSchemaRegistry, FieldSchema, SceneJsonObject} from "../../engine/scene";
import type {EditorEntityLinks, EditorLinkedComponent, EditorLinkedResource} from "../editorProtocol";
import {encodeFullFieldValue} from "./entityInspection";
import {fieldsOf} from "./fieldEditing";
import {subtreeOf} from "./hierarchyEditing";

type LinkTest = (target: Entity) => boolean;

function ignore(): void {
}

function targetsOf(registry: ComponentSchemaRegistry, field: FieldSchema, value: unknown, path: string): Entity[] {
    const targets: Entity[] = [];
    const context: FieldEncodeContext = {
        sceneIdOf: entity => {
            targets.push(entity);
            return entity;
        },
        reportDanglingEntity: ignore,
        reportUnsavedAsset: ignore,
        fieldTypes: registry,
    };
    encodeFieldValue(field, value, context, path);
    return targets.filter(target => target !== NULL_ENTITY);
}

function linkingFields(registry: ComponentSchemaRegistry, schema: Pick<ComponentSchema, "name" | "fields">, target: object, links: LinkTest): FieldSchema[] {
    const values = fieldsOf(target as Component);
    return schema.fields.filter(field => refersToEntities(field) && targetsOf(registry, field, values[field.key], `${schema.name}.${field.key}`).some(links));
}

export function linksAcrossSubtrees(world: World, registry: ComponentSchemaRegistry, roots: readonly Entity[]): EditorEntityLinks {
    const members = new Set(roots.flatMap(root => subtreeOf(world, root)));
    const linkable = new Map<AnyCT, ComponentSchema | undefined>();
    const linkableSchemaOf = (type: AnyCT): ComponentSchema | undefined => {
        if (!linkable.has(type)) {
            const schema = registry.byType(type);
            linkable.set(type, schema !== undefined && schema.persistence === "fields" && schema.ctor !== Parent && hasEntityFields(schema) ? schema : undefined);
        }
        return linkable.get(type);
    };

    const components: EditorLinkedComponent[] = [];
    for (const {entity, archetype, row} of sceneRowsInCreationOrder(world)) {
        const inside = members.has(entity);
        const crosses: LinkTest = target => members.has(target) !== inside && world.entityManager.exists(target);
        for (const type of archetype.componentTypes) {
            const schema = linkableSchemaOf(type);
            if (schema === undefined) continue;
            const component = archetype.getColumn(type)!.get(row) as Component;
            const linking = linkingFields(registry, schema, component, crosses);
            if (linking.length === 0) continue;
            const values: SceneJsonObject = {};
            for (const field of schema.fields) values[field.key] = encodeFullFieldValue(world, registry, field, fieldsOf(component)[field.key], `${schema.name}.${field.key}`);
            components.push({
                entity,
                typeName: schema.name,
                values,
                linkingKeys: linking.map(field => field.key),
                lostWithoutLinks: linking.some(field => isEntityField(field) && !field.nullable),
            });
        }
    }

    const resources: EditorLinkedResource[] = [];
    const isMember: LinkTest = target => members.has(target);
    for (const schema of registry.resourceSchemas) {
        const resource = hasEntityFields(schema) ? world.resources.tryGet(schema.ctor) : undefined;
        if (resource === undefined) continue;
        for (const field of linkingFields(registry, schema, resource, isMember)) {
            const value = encodeFullFieldValue(world, registry, field, fieldsOf(resource as unknown as Component)[field.key], `${schema.name}.${field.key}`);
            resources.push({typeName: schema.name, key: field.key, value});
        }
    }
    return {components, resources};
}

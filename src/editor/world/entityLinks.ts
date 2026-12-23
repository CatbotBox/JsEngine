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

interface FieldLinks {
    readonly field: FieldSchema;
    readonly targets: readonly Entity[];
}

interface CollectedLinks {
    readonly components: EditorLinkedComponent[];
    readonly resources: EditorLinkedResource[];
}

function fieldLinksOf(registry: ComponentSchemaRegistry, schema: Pick<ComponentSchema, "name" | "fields">, target: object): FieldLinks[] {
    const values = fieldsOf(target as Component);
    return schema.fields.filter(refersToEntities).map(field => ({field, targets: targetsOf(registry, field, values[field.key], `${schema.name}.${field.key}`)}));
}

function groupIndexByMember(world: World, groups: readonly (readonly Entity[])[]): Map<Entity, number> {
    const groupOf = new Map<Entity, number>();
    groups.forEach((roots, group) => {
        for (const entity of roots.flatMap(root => subtreeOf(world, root))) {
            if ((groupOf.get(entity) ?? group) !== group) throw new Error(`Entity ${entity} is in two of the captured groups`);
            groupOf.set(entity, group);
        }
    });
    return groupOf;
}

export function linksAcrossGroups(world: World, registry: ComponentSchemaRegistry, groups: readonly (readonly Entity[])[]): EditorEntityLinks[] {
    const groupOf = groupIndexByMember(world, groups);
    const collected = groups.map((): CollectedLinks => ({components: [], resources: []}));
    const linkable = new Map<AnyCT, ComponentSchema | undefined>();
    const linkableSchemaOf = (type: AnyCT): ComponentSchema | undefined => {
        if (!linkable.has(type)) {
            const schema = registry.byType(type);
            linkable.set(type, schema !== undefined && schema.persistence === "fields" && schema.ctor !== Parent && hasEntityFields(schema) ? schema : undefined);
        }
        return linkable.get(type);
    };

    for (const {entity, archetype, row} of sceneRowsInCreationOrder(world)) {
        const own = groupOf.get(entity);
        for (const type of archetype.componentTypes) {
            const schema = linkableSchemaOf(type);
            if (schema === undefined) continue;
            const component = archetype.getColumn(type)!.get(row) as Component;
            const fieldsByGroup = new Map<number, Set<FieldSchema>>();
            for (const {field, targets} of fieldLinksOf(registry, schema, component)) {
                for (const target of targets) {
                    const other = groupOf.get(target);
                    if (other === own || !world.entityManager.exists(target)) continue;
                    for (const group of [own, other]) {
                        if (group === undefined) continue;
                        if (!fieldsByGroup.has(group)) fieldsByGroup.set(group, new Set());
                        fieldsByGroup.get(group)!.add(field);
                    }
                }
            }
            if (fieldsByGroup.size === 0) continue;
            const values: SceneJsonObject = {};
            for (const field of schema.fields) values[field.key] = encodeFullFieldValue(world, registry, field, fieldsOf(component)[field.key], `${schema.name}.${field.key}`);
            for (const [group, linkingFields] of fieldsByGroup) {
                const linking = [...linkingFields];
                collected[group].components.push({
                    entity,
                    typeName: schema.name,
                    values,
                    linkingKeys: linking.map(field => field.key),
                    lostWithoutLinks: linking.some(field => isEntityField(field) && !field.nullable),
                });
            }
        }
    }

    for (const schema of registry.resourceSchemas) {
        const resource = hasEntityFields(schema) ? world.resources.tryGet(schema.ctor) : undefined;
        if (resource === undefined) continue;
        for (const {field, targets} of fieldLinksOf(registry, schema, resource)) {
            const linkedGroups = new Set(targets.map(target => groupOf.get(target)).filter(group => group !== undefined));
            if (linkedGroups.size === 0) continue;
            const value = encodeFullFieldValue(world, registry, field, fieldsOf(resource as unknown as Component)[field.key], `${schema.name}.${field.key}`);
            for (const group of linkedGroups) collected[group].resources.push({typeName: schema.name, key: field.key, value});
        }
    }
    return collected;
}

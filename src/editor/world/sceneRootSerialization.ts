import type {Entity, World} from "../../engine/core";
import {encodeFieldValue, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION, serializeEntities} from "../../engine/scene";
import type {ComponentSchemaRegistry, FieldEncodeContext, SceneDocument, SceneFieldValues, SceneSaveOptions, SerializedScene} from "../../engine/scene";

type EncodedResources = {[resourceName: string]: SceneFieldValues};

export function emptySceneDocument(): SceneDocument {
    return {format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: []};
}

function fieldsOf(value: object): Record<string, unknown> {
    return value as unknown as Record<string, unknown>;
}

function encodedResources(world: World, registry: ComponentSchemaRegistry, context: FieldEncodeContext): EncodedResources | undefined {
    let resources: EncodedResources | undefined;
    for (const schema of registry.resourceSchemas) {
        const resource = world.resources.tryGet(schema.ctor);
        if (resource === undefined) continue;
        const values: SceneFieldValues = {};
        const current = fieldsOf(resource);
        for (const field of schema.fields) values[field.key] = encodeFieldValue(field, current[field.key], context, `resources.${schema.name}.${field.key}`);
        (resources ??= {})[schema.name] = values;
    }
    return resources;
}

export function serializeSceneRoots(world: World, registry: ComponentSchemaRegistry, roots: readonly Entity[], withResources: boolean, options: SceneSaveOptions): SerializedScene {
    const saved = serializeEntities(world, registry, roots, options);
    if (!withResources) return saved;
    const recordIds = new Map<Entity, number>();
    saved.entities.forEach((entity, index) => recordIds.set(entity, saved.document.entities[index].id));
    const danglingEntityRefs = [...saved.report.danglingEntityRefs];
    const unsavedAssets = [...saved.report.unsavedAssets];
    const resources = encodedResources(world, registry, {
        sceneIdOf: entity => recordIds.get(entity),
        reportDanglingEntity: path => danglingEntityRefs.push(path),
        reportUnsavedAsset: path => unsavedAssets.push(path),
        inlineSpriteImageEncodings: new Map(),
        fieldTypes: registry,
    });
    return {
        document: resources === undefined ? saved.document : {...saved.document, resources},
        entities: saved.entities,
        report: {skippedComponentTypes: saved.report.skippedComponentTypes, danglingEntityRefs, unsavedAssets},
    };
}

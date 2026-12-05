import {PARENT_COMPONENT_NAME, sceneJsonEquals} from "../../engine/scene";
import type {ComponentSchemaRegistry, SceneDocument, SceneEntityRecord, SceneFieldValues, SceneJsonObject} from "../../engine/scene";
import {jsonValueNode} from "./jsonValueTree";
import {encodedFieldDefaults} from "./schemaDefaults";
import {sceneEntityForest} from "./sceneEntities";
import type {SceneEntityNode} from "./sceneEntities";
import {textNode} from "./textTree";
import type {Inspection, TextNode} from "./textTree";

export type FieldSelection = "changedFields" | "allFields";

export interface ComponentFields {
    readonly type: string;
    readonly hasSchema: boolean;
    readonly fields: SceneFieldValues;
    readonly fieldsNotInSchema: readonly string[];
}

const DISABLED_MARK = " [disabled]";
const NAME_SEPARATOR = ", ";
const NO_SCHEMA_MARK = " (no schema)";
const NOT_IN_SCHEMA_MARK = " (not in schema)";
const RESOURCES_LABEL = "resources";

export type LabelledEntity = Pick<SceneEntityRecord, "id" | "name" | "enabled">;

export function entityLabel(entity: LabelledEntity): string {
    const name = entity.name === null ? "" : ` ${entity.name}`;
    return `${entity.id}${name}${entity.enabled ? "" : DISABLED_MARK}`;
}

function componentNames(entity: SceneEntityRecord): string[] {
    return Object.keys(entity.components);
}

function treeLine(entity: SceneEntityRecord): string {
    const names = componentNames(entity).filter(name => name !== PARENT_COMPONENT_NAME);
    return names.length === 0 ? entityLabel(entity) : `${entityLabel(entity)}: ${names.join(NAME_SEPARATOR)}`;
}

function treeNode(node: SceneEntityNode): TextNode {
    return textNode(treeLine(node.entity), node.children.map(treeNode));
}

function treeJson(node: SceneEntityNode): object {
    const {id, name, enabled} = node.entity;
    return {id, name, enabled, components: componentNames(node.entity), children: node.children.map(treeJson)};
}

export function inspectSceneTree(document: SceneDocument, projectPath: string): Inspection {
    const forest = sceneEntityForest(document);
    const resources = Object.keys(document.resources ?? {});
    const resourceNodes = resources.length === 0 ? [] : [textNode(`${RESOURCES_LABEL}: ${resources.join(NAME_SEPARATOR)}`)];
    return {
        json: {path: projectPath, entities: forest.map(treeJson), resources},
        nodes: [...forest.map(treeNode), ...resourceNodes],
    };
}

function changedFields(saved: SceneFieldValues, defaults: SceneJsonObject): SceneFieldValues {
    const changed: SceneFieldValues = {};
    for (const [key, value] of Object.entries(saved)) {
        const defaultValue = defaults[key];
        if (defaultValue === undefined || !sceneJsonEquals(value, defaultValue)) changed[key] = value;
    }
    return changed;
}

export function componentFieldsOf(registry: ComponentSchemaRegistry, type: string, saved: SceneFieldValues, selection: FieldSelection): ComponentFields {
    const schema = registry.byName(type);
    if (schema === undefined) return {type, hasSchema: false, fields: saved, fieldsNotInSchema: []};
    const known = new Set(schema.fields.map(field => field.key));
    const fieldsNotInSchema = Object.keys(saved).filter(key => !known.has(key));
    const fields = selection === "allFields" ? saved : changedFields(saved, encodedFieldDefaults(registry, schema));
    return {type, hasSchema: true, fields, fieldsNotInSchema};
}

export function componentNode(component: ComponentFields): TextNode {
    const notInSchema = new Set(component.fieldsNotInSchema);
    const fieldNodes = Object.entries(component.fields).map(([key, value]) => jsonValueNode(notInSchema.has(key) ? key + NOT_IN_SCHEMA_MARK : key, value));
    return textNode(component.hasSchema ? component.type : component.type + NO_SCHEMA_MARK, fieldNodes);
}

export function inspectSceneEntity(registry: ComponentSchemaRegistry, entity: SceneEntityRecord, projectPath: string, selection: FieldSelection): Inspection {
    const components = Object.entries(entity.components).map(([type, saved]) => componentFieldsOf(registry, type, saved, selection));
    const {id, name, enabled} = entity;
    return {
        json: {path: projectPath, entity: {id, name, enabled, components}},
        nodes: [textNode(entityLabel(entity), components.map(componentNode))],
    };
}

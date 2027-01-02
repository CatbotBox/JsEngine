import {sceneJsonEquals} from "../../engine/scene";
import type {ComponentSchemaRegistry, SceneDocument, SceneEntityRecord, SceneFieldValues, SceneJsonObject} from "../../engine/scene";
import {usageError} from "../cliArguments";
import type {CliError} from "../cliArguments";
import type {OutputExtent} from "../output/inspectionOutput";
import {fieldValueNode} from "./assetInspection";
import {validNamesHint} from "./closeMatchHint";
import {ComponentNameTexts, TOP_DEPTH} from "./componentNames";
import {forestWith} from "./entityForest";
import {fieldAtPath, fieldPathText} from "./fieldPath";
import type {FieldPath} from "./fieldPath";
import {jsonValueNode} from "./jsonValueTree";
import {encodedFieldDefaults} from "./schemaDefaults";
import {sceneEntityForest} from "./sceneEntities";
import type {SceneEntityNode} from "./sceneEntities";
import {textNode} from "./textTree";
import type {Inspection, TextNode} from "./textTree";

export type FieldSelection = "changedFields" | "allFields";

export interface ComponentFields {
    readonly type: string;
    readonly fields: SceneFieldValues;
    readonly hasNoSchema?: true;
    readonly fieldsNotInSchema?: readonly string[];
}

const DISABLED_MARK = " [disabled]";
const NAME_SEPARATOR = ", ";
const NO_SCHEMA_MARK = " (no schema)";
const NOT_IN_SCHEMA_MARK = " (not in schema)";
const RESOURCES_LABEL = "resources";
const DEFAULTS_LABEL = "defaults only";

export interface TreeSelection {
    readonly extent: OutputExtent;
    readonly textOrNone: string | undefined;
}

export function nothingFound(container: string, text: string): CliError {
    return usageError(`${container} has no entity whose name or components contain "${text}"`);
}

export type LabelledEntity = Pick<SceneEntityRecord, "id" | "name" | "enabled">;

export function entityLabel(entity: LabelledEntity): string {
    const name = entity.name === null ? "" : ` ${entity.name}`;
    return `${entity.id}${name}${entity.enabled ? "" : DISABLED_MARK}`;
}

function componentNames(entity: SceneEntityRecord): string[] {
    return Object.keys(entity.components);
}

export interface ListedComponents {
    readonly name: string | null;
    readonly componentNames: readonly string[];
}

export function hasText({name, componentNames}: ListedComponents, lowerText: string): boolean {
    return [name ?? "", ...componentNames].some(text => text.toLowerCase().includes(lowerText));
}

function treeJson({entity, children}: SceneEntityNode): object {
    const {id, name, enabled} = entity;
    return {id, name, ...(enabled ? {} : {enabled}), components: componentNames(entity), ...(children.length === 0 ? {} : {children: children.map(treeJson)})};
}

export function inspectSceneTree(document: SceneDocument, projectPath: string, {extent, textOrNone}: TreeSelection): Inspection {
    const everyEntity = sceneEntityForest(document);
    const resources = Object.keys(document.resources ?? {});
    const lowerText = textOrNone?.toLowerCase();
    const forest = lowerText === undefined ? everyEntity : forestWith(everyEntity, entity => hasText({name: entity.name, componentNames: componentNames(entity)}, lowerText));
    if (forest.length === 0 && textOrNone !== undefined) throw nothingFound(projectPath, textOrNone);
    const texts = new ComponentNameTexts(extent);
    const treeNode = ({entity, children}: SceneEntityNode, depth: number): TextNode => {
        const line = entityLabel(entity) + texts.textOf(entity.id, componentNames(entity), depth);
        return textNode(line, children.map(child => treeNode(child, depth + 1)));
    };
    const showsResources = textOrNone === undefined && resources.length > 0;
    return {
        json: {path: projectPath, entities: forest.map(treeJson), ...(textOrNone === undefined ? {resources} : {})},
        nodes: [
            ...forest.map(node => treeNode(node, TOP_DEPTH)),
            ...(showsResources ? [textNode(`${RESOURCES_LABEL}: ${resources.join(NAME_SEPARATOR)}`)] : []),
            ...texts.noteNodes(),
        ],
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
    if (schema === undefined) return {type, fields: saved, hasNoSchema: true};
    const known = new Set(schema.fields.map(field => field.key));
    const fieldsNotInSchema = Object.keys(saved).filter(key => !known.has(key));
    const defaults = encodedFieldDefaults(registry, schema);
    const fields = selection === "allFields" ? {...defaults, ...saved} : changedFields(saved, defaults);
    return fieldsNotInSchema.length === 0 ? {type, fields} : {type, fields, fieldsNotInSchema};
}

export function componentNode(component: ComponentFields): TextNode {
    const notInSchema = new Set(component.fieldsNotInSchema ?? []);
    const fieldNodes = Object.entries(component.fields).map(([key, value]) => jsonValueNode(notInSchema.has(key) ? key + NOT_IN_SCHEMA_MARK : key, value));
    return textNode(component.hasNoSchema === true ? component.type + NO_SCHEMA_MARK : component.type, fieldNodes);
}

export function componentNodes(components: readonly ComponentFields[]): TextNode[] {
    const isUnchanged = ({fields, hasNoSchema}: ComponentFields) => hasNoSchema !== true && Object.keys(fields).length === 0;
    const unchanged = components.filter(isUnchanged).map(component => component.type);
    const defaults = unchanged.length === 0 ? [] : [textNode(`${DEFAULTS_LABEL}: ${unchanged.join(NAME_SEPARATOR)}`)];
    return [...components.filter(component => !isUnchanged(component)).map(componentNode), ...defaults];
}

export function inspectSceneEntity(registry: ComponentSchemaRegistry, entity: SceneEntityRecord, projectPath: string, selection: FieldSelection): Inspection {
    const components = Object.entries(entity.components).map(([type, saved]) => componentFieldsOf(registry, type, saved, selection));
    const {id, name, enabled} = entity;
    return {
        json: {path: projectPath, entity: {id, name, enabled, components}},
        nodes: [textNode(entityLabel(entity), componentNodes(components))],
    };
}

export function inspectSceneField(registry: ComponentSchemaRegistry, entity: SceneEntityRecord, projectPath: string, path: FieldPath, selection: FieldSelection): Inspection {
    const [type, ...fieldPath] = path;
    const saved = entity.components[String(type)];
    if (saved === undefined) throw usageError(`${entityLabel(entity)} has no ${type}${validNamesHint(String(type), componentNames(entity))}`);
    const {id, name} = entity;
    if (fieldPath.length === 0) {
        const component = componentFieldsOf(registry, String(type), saved, selection);
        return {json: {path: projectPath, entity: {id, name}, component}, nodes: [componentNode(component)]};
    }
    const {fields} = componentFieldsOf(registry, String(type), saved, "allFields");
    const field = fieldPathText(path);
    const {value} = fieldAtPath(fields, fieldPath, `${entityLabel(entity)} ${type}`);
    return {json: {path: projectPath, entity: {id, name}, field, value}, nodes: [fieldValueNode(field, path, value)]};
}

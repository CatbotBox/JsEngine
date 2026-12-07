import type {Entity} from "../../engine/core";
import {PARENT_COMPONENT_NAME} from "../../engine/scene";
import type {ComponentSchemaRegistry, SceneFieldValues} from "../../engine/scene";
import type {EditorComponentDetails, EditorEntityDetails, EditorEntitySummary, EditorSceneRef, EditorServiceState, ListEntitiesResult} from "../../editor/editorProtocol";
import {usageError} from "../cliArguments";
import {closeMatchHint} from "../projectData/closeMatchHint";
import {entityNamedIn} from "../projectData/sceneEntities";
import {componentFieldsOf, componentNode, entityLabel} from "../projectData/sceneInspection";
import type {FieldSelection} from "../projectData/sceneInspection";
import {textNode} from "../projectData/textTree";
import type {Inspection, TextNode} from "../projectData/textTree";

export interface LiveEntityNode {
    readonly entity: EditorEntitySummary;
    readonly children: readonly LiveEntityNode[];
}

type LiveEntityHeader = Pick<EditorEntitySummary, "entity" | "name" | "enabled">;

export const THE_WORLD = "the world";

const CHILDREN_COMPONENT_NAME = "Children";
const STRUCTURE_COMPONENTS: ReadonlySet<string> = new Set([PARENT_COMPONENT_NAME, CHILDREN_COMPONENT_NAME]);
const NAME_SEPARATOR = ", ";
const NOT_INSPECTABLE_LABEL = "not inspectable";
const ONE_SCENE = 1;
const ROOT: Entity | null = null;

export function liveEntityLabel(entity: LiveEntityHeader): string {
    return entityLabel({id: entity.entity, name: entity.name, enabled: entity.enabled});
}

export function liveEntityNamed(entities: readonly EditorEntitySummary[], nameOrId: string): EditorEntitySummary {
    return entityNamedIn({entities, idOf: entity => entity.entity, nameOf: entity => entity.name}, nameOrId, THE_WORLD);
}

export function liveEntityForest(entities: readonly EditorEntitySummary[]): LiveEntityNode[] {
    const handles = new Set(entities.map(entity => entity.entity));
    const childrenByParent = new Map<Entity | null, EditorEntitySummary[]>();
    for (const entity of entities) {
        const key = entity.parent !== null && handles.has(entity.parent) ? entity.parent : ROOT;
        let siblings = childrenByParent.get(key);
        if (siblings === undefined) childrenByParent.set(key, siblings = []);
        siblings.push(entity);
    }
    const listOrder = new Map(entities.map((entity, index) => [entity, index]));
    const bySiblingOrder = (a: EditorEntitySummary, b: EditorEntitySummary) => (a.siblingIndex - b.siblingIndex) || (listOrder.get(a)! - listOrder.get(b)!);
    const nodesUnder = (parent: Entity | null): LiveEntityNode[] => [...childrenByParent.get(parent) ?? []]
        .sort(bySiblingOrder)
        .map(entity => ({entity, children: nodesUnder(entity.entity)}));
    return nodesUnder(ROOT);
}

function treeLine(entity: EditorEntitySummary): string {
    const names = entity.componentTypeNames.filter(name => !STRUCTURE_COMPONENTS.has(name));
    const prefab = entity.prefabSourcePath === null ? "" : ` (prefab ${entity.prefabSourcePath})`;
    return names.length === 0 ? liveEntityLabel(entity) + prefab : `${liveEntityLabel(entity)}${prefab}: ${names.join(NAME_SEPARATOR)}`;
}

function treeNode(node: LiveEntityNode): TextNode {
    return textNode(treeLine(node.entity), node.children.map(treeNode));
}

function treeJson(node: LiveEntityNode): object {
    const {entity, recordId, name, enabled, prefabSourcePath, componentTypeNames} = node.entity;
    return {id: entity, recordId, name, enabled, prefab: prefabSourcePath, components: componentTypeNames, children: node.children.map(treeJson)};
}

function sceneLabel(scene: EditorSceneRef, activeSceneId: number): string {
    const active = scene.id === activeSceneId ? " (active)" : "";
    return `scene ${scene.path ?? `#${scene.id}`}${active}`;
}

export function liveEntityTree(list: ListEntitiesResult): Inspection {
    const forest = liveEntityForest(list.entities);
    const json = {scenes: list.scenes, activeSceneId: list.activeSceneId, entities: forest.map(treeJson)};
    if (list.scenes.length <= ONE_SCENE) return {json, nodes: forest.map(treeNode)};
    const known = new Set(list.scenes.map(scene => scene.id));
    const sceneNodes = list.scenes.map(scene => textNode(sceneLabel(scene, list.activeSceneId), forest.filter(node => node.entity.sceneId === scene.id).map(treeNode)));
    const unplaced = forest.filter(node => !known.has(node.entity.sceneId)).map(treeNode);
    return {json, nodes: [...sceneNodes, ...unplaced]};
}

export function componentOfEntity(details: EditorEntityDetails, typeName: string): EditorComponentDetails {
    const component = details.components.find(candidate => candidate.typeName === typeName);
    if (component !== undefined) return component;
    throw usageError(`${liveEntityLabel(details)} has no ${typeName}${closeMatchHint(typeName, details.components.map(candidate => candidate.typeName))}`);
}

export function liveEntityInspection(registry: ComponentSchemaRegistry, details: EditorEntityDetails, selection: FieldSelection, onlyTypeOrNone: string | undefined): Inspection {
    const shown = onlyTypeOrNone === undefined ? details.components : [componentOfEntity(details, onlyTypeOrNone)];
    const inspectable = shown.filter(component => component.inspectable).map(component => componentFieldsOf(registry, component.typeName, component.fields as SceneFieldValues, selection));
    const notInspectable = shown.filter(component => !component.inspectable).map(component => component.typeName);
    const notInspectableNodes = notInspectable.length === 0 ? [] : [textNode(`${NOT_INSPECTABLE_LABEL}: ${notInspectable.join(NAME_SEPARATOR)}`)];
    const {entity, recordId, name, enabled, parent} = details;
    return {
        json: {entity: {id: entity, recordId, name, enabled, parent}, components: inspectable, notInspectable},
        nodes: [textNode(liveEntityLabel(details), [...inspectable.map(componentNode), ...notInspectableNodes])],
    };
}

export function modeText(state: Pick<EditorServiceState, "mode" | "gameplayTicks">): string {
    switch (state.mode) {
        case "edit":
            return "editing";
        case "play":
            return `playing at gameplay tick ${state.gameplayTicks}`;
        case "paused":
            return `paused at gameplay tick ${state.gameplayTicks}`;
    }
}

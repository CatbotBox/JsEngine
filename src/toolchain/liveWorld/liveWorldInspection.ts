import type {Entity} from "../../engine/core";
import type {ComponentSchemaRegistry, SceneFieldValues} from "../../engine/scene";
import type {EditorComponentDetails, EditorEntityDetails, EditorEntitySummary, EditorSceneRef, EditorServiceState, ListEntitiesResult} from "../../editor/editorProtocol";
import {usageError} from "../cliArguments";
import {validNamesHint} from "../projectData/closeMatchHint";
import {ComponentNameTexts, TOP_DEPTH} from "../projectData/componentNames";
import {forestWith} from "../projectData/entityForest";
import type {EntityNode} from "../projectData/entityForest";
import {entityNamedIn} from "../projectData/sceneEntities";
import {componentFieldsOf, componentNodes, entityLabel, hasText, nothingFound} from "../projectData/sceneInspection";
import type {FieldSelection, TreeSelection} from "../projectData/sceneInspection";
import {textNode} from "../projectData/textTree";
import type {Inspection, TextNode} from "../projectData/textTree";

export type LiveEntityNode = EntityNode<EditorEntitySummary>;

type LiveEntityHeader = Pick<EditorEntitySummary, "entity" | "name" | "enabled">;

export const THE_WORLD = "the world";

const NAME_SEPARATOR = ", ";
const NOT_INSPECTABLE_LABEL = "not inspectable";
const ONE_SCENE = 1;
const ROOT: Entity | null = null;

export function liveEntityLabel(entity: LiveEntityHeader): string {
    return entityLabel({id: entity.entity, name: entity.name, enabled: entity.enabled});
}

export function liveEntityNamed(entities: readonly EditorEntitySummary[], nameOrId: string): EditorEntitySummary {
    return entityNamedIn({entities, idOf: entity => entity.entity, nameOf: entity => entity.name, listingCommand: "jsengine world entities"}, nameOrId, THE_WORLD);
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

function prefabText({prefabSourcePath}: EditorEntitySummary): string {
    return prefabSourcePath === null ? "" : ` (prefab ${prefabSourcePath})`;
}

function treeJson({entity: summary, children}: LiveEntityNode): object {
    const {entity, recordId, name, enabled, prefabSourcePath, componentTypeNames} = summary;
    return {
        id: entity,
        recordId,
        name,
        ...(enabled ? {} : {enabled}),
        ...(prefabSourcePath === null ? {} : {prefab: prefabSourcePath}),
        components: componentTypeNames,
        ...(children.length === 0 ? {} : {children: children.map(treeJson)}),
    };
}

function sceneLabel(scene: EditorSceneRef, activeSceneId: number): string {
    const active = scene.id === activeSceneId ? " (active)" : "";
    return `scene ${scene.path ?? `#${scene.id}`}${active}`;
}

export function liveEntityTree(list: ListEntitiesResult, {extent, textOrNone}: TreeSelection): Inspection {
    const everyEntity = liveEntityForest(list.entities);
    const lowerText = textOrNone?.toLowerCase();
    const forest = lowerText === undefined ? everyEntity : forestWith(everyEntity, ({name, componentTypeNames}) => hasText({name, componentNames: componentTypeNames}, lowerText));
    if (forest.length === 0 && textOrNone !== undefined) throw nothingFound(THE_WORLD, textOrNone);
    const texts = new ComponentNameTexts(extent);
    const nodesAt = (nodes: readonly LiveEntityNode[], depth: number): TextNode[] => nodes.map(({entity, children}) => {
        const line = liveEntityLabel(entity) + prefabText(entity) + texts.textOf(entity.entity, entity.componentTypeNames, depth);
        return textNode(line, nodesAt(children, depth + 1));
    });
    const json = {scenes: list.scenes, activeSceneId: list.activeSceneId, entities: forest.map(treeJson)};
    if (list.scenes.length <= ONE_SCENE) return {json, nodes: [...nodesAt(forest, TOP_DEPTH), ...texts.noteNodes()]};
    const known = new Set(list.scenes.map(scene => scene.id));
    const sceneNodes = list.scenes.map(scene => textNode(sceneLabel(scene, list.activeSceneId), nodesAt(forest.filter(node => node.entity.sceneId === scene.id), TOP_DEPTH)));
    const unplaced = nodesAt(forest.filter(node => !known.has(node.entity.sceneId)), TOP_DEPTH);
    return {json, nodes: [...sceneNodes, ...unplaced, ...texts.noteNodes()]};
}

export function componentOfEntity(details: EditorEntityDetails, typeName: string): EditorComponentDetails {
    const component = details.components.find(candidate => candidate.typeName === typeName);
    if (component !== undefined) return component;
    throw usageError(`${liveEntityLabel(details)} has no ${typeName}${validNamesHint(typeName, details.components.map(candidate => candidate.typeName))}`);
}

export function liveEntityInspection(registry: ComponentSchemaRegistry, details: EditorEntityDetails, selection: FieldSelection, onlyTypeOrNone: string | undefined): Inspection {
    const shown = onlyTypeOrNone === undefined ? details.components : [componentOfEntity(details, onlyTypeOrNone)];
    const inspectable = shown.filter(component => component.inspectable).map(component => componentFieldsOf(registry, component.typeName, component.fields as SceneFieldValues, selection));
    const notInspectable = shown.filter(component => !component.inspectable).map(component => component.typeName);
    const notInspectableNodes = notInspectable.length === 0 ? [] : [textNode(`${NOT_INSPECTABLE_LABEL}: ${notInspectable.join(NAME_SEPARATOR)}`)];
    const {entity, recordId, name, enabled, parent} = details;
    return {
        json: {entity: {id: entity, recordId, name, enabled, parent}, components: inspectable, notInspectable},
        nodes: [textNode(liveEntityLabel(details), [...componentNodes(inspectable), ...notInspectableNodes])],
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

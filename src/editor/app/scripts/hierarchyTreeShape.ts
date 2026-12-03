import type {Entity} from "@jsengine/engine/core";
import type {UiTreeKey} from "@jsengine/engine/ui";
import type {EditorEntitySummary} from "../../editorProtocol";
import {entitySummaryLabel} from "../../model/entityTree";
import type {EntityTreeNode} from "../../model/entityTree";
import {sceneGroupText} from "../../model/sceneHierarchy";
import type {SceneGroup} from "../../model/sceneHierarchy";

export const START_SCENE_SUFFIX = " (start)";

const FIELD_SEPARATOR = "\t";
const LINE_SEPARATOR = "\n";
const TYPE_NAME_SEPARATOR = ",";
const NO_SUFFIX = "";
const ROOT_ENTITY_DEPTH = 1;

export function sceneRowLabel(group: SceneGroup, startSuffix: string = START_SCENE_SUFFIX): string {
    return sceneGroupText(group) + (group.start ? startSuffix : NO_SUFFIX);
}

export class HierarchyTreeShape {
    public readonly roots: UiTreeKey[] = [];
    public readonly children = new Map<UiTreeKey, readonly UiTreeKey[]>();
    public readonly labels = new Map<UiTreeKey, string>();
    public readonly summaries = new Map<Entity, EditorEntitySummary>();
    public readonly groups = new Map<UiTreeKey, SceneGroup>();
    public readonly signature: string;

    public constructor(groups: readonly SceneGroup[], startSuffix: string = START_SCENE_SUFFIX) {
        const lines: string[] = [];
        for (const group of groups) {
            const label = sceneRowLabel(group, startSuffix);
            this.roots.push(group.key);
            this.groups.set(group.key, group);
            this.labels.set(group.key, label);
            this.children.set(group.key, group.roots.map(node => node.item.entity));
            lines.push([group.key, label].join(FIELD_SEPARATOR));
            this.addNodes(group.roots, ROOT_ENTITY_DEPTH, lines);
        }
        this.signature = lines.join(LINE_SEPARATOR);
    }

    private addNodes(nodes: readonly EntityTreeNode[], depth: number, lines: string[]): void {
        for (const node of nodes) {
            const summary = node.item;
            const label = entitySummaryLabel(summary);
            this.summaries.set(summary.entity, summary);
            this.labels.set(summary.entity, label);
            this.children.set(summary.entity, node.children.map(child => child.item.entity));
            lines.push([depth, summary.entity, label, summary.enabled, summary.prefabSourcePath, summary.componentTypeNames.join(TYPE_NAME_SEPARATOR)].join(FIELD_SEPARATOR));
            this.addNodes(node.children, depth + 1, lines);
        }
    }
}

import {buildTree} from "../../engine/ui/tree/treeRows";
import type {TreeNode} from "../../engine/ui/tree/treeRows";
import type {EditorEntitySummary} from "../editorProtocol";
import {entityLabel} from "./fieldValueText";

export type EntityTreeNode = TreeNode<EditorEntitySummary>;

export function entitySummaryLabel(summary: EditorEntitySummary): string {
    return entityLabel(summary.entity, summary.name);
}

export function buildEntityTree(entities: readonly EditorEntitySummary[]): EntityTreeNode[] {
    return buildTree(entities, summary => summary.entity, summary => summary.parent, summary => summary.siblingIndex);
}

import type {Entity} from "../../engine/core";
import {buildTree, flattenTree, preorderKeys, treeNodeShape} from "../../engine/ui/tree/treeRows";
import type {TreeNode} from "../../engine/ui/tree/treeRows";
import type {EditorEntitySummary} from "../editorProtocol";
import {entityLabel} from "./fieldValueText";
import {isEmptySearch, matchesHierarchySearch} from "./hierarchySearch";
import type {HierarchySearch} from "./hierarchySearch";

export type EntityTreeNode = TreeNode<EditorEntitySummary>;

export interface EntityTreeRow {
    readonly summary: EditorEntitySummary;
    readonly depth: number;
    readonly hasChildren: boolean;
    readonly expanded: boolean;
}

export interface EntityTreeRows {
    readonly rows: readonly EntityTreeRow[];
    readonly hiddenCount: number;
}

export const ENTITY_TREE_ROW_LIMIT = 500;

const NOTHING_COLLAPSED: ReadonlySet<Entity> = new Set();
const SUMMARY_SHAPE = treeNodeShape((summary: EditorEntitySummary) => summary);
const ENTITY_SHAPE = treeNodeShape((summary: EditorEntitySummary) => summary.entity);

export function entitySummaryLabel(summary: EditorEntitySummary): string {
    return entityLabel(summary.entity, summary.name);
}

export function buildEntityTree(entities: readonly EditorEntitySummary[]): EntityTreeNode[] {
    return buildTree(entities, summary => summary.entity, summary => summary.parent, summary => summary.siblingIndex);
}

export function entityTreeRows(
    roots: readonly EntityTreeNode[],
    search: HierarchySearch,
    rowLimit: number,
    collapsed: ReadonlySet<Entity> = NOTHING_COLLAPSED,
): EntityTreeRows {
    const searching = !isEmptySearch(search);
    const shownCollapsed = searching ? NOTHING_COLLAPSED : collapsed;
    const flattened = flattenTree(roots, SUMMARY_SHAPE, {
        isCollapsed: summary => shownCollapsed.has(summary.entity),
        matches: searching ? summary => matchesHierarchySearch(search, entitySummaryLabel(summary), summary.componentTypeNames) : undefined,
        rowLimit,
    });
    const rows = flattened.rows.map(row => ({summary: row.key, depth: row.depth, hasChildren: row.hasChildren, expanded: row.expanded}));
    return {rows, hiddenCount: flattened.hiddenCount};
}

export function preorderEntities(roots: readonly EntityTreeNode[]): Entity[] {
    return preorderKeys(roots, ENTITY_SHAPE);
}

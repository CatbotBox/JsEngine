import type {Entity, World} from "../../core";
import type {TreeRow} from "../tree/treeRows";
import type {UiContentBox} from "../node/uiContentBox";
import {measuredContentOf} from "../node/uiEntityContent";
import {pointerColumnsFrom} from "../input/uiPointerColumns";
import {TREE_DISCLOSURE_COLUMNS, treeIndentColumnsOf} from "./uiTreeView";
import type {UiTreeKey, UiTreeView} from "./uiTreeView";

export function isOnTreeDisclosure(world: World, view: Readonly<UiTreeView>, rowEntity: Entity, row: TreeRow<UiTreeKey>, x: number, content: UiContentBox): boolean {
    if (!row.hasChildren) return false;
    const start = row.depth * treeIndentColumnsOf(view);
    const column = Math.floor(pointerColumnsFrom(world, rowEntity, measuredContentOf(world.entityManager, rowEntity, content).left, x));
    return column >= start && column < start + TREE_DISCLOSURE_COLUMNS;
}

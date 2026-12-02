import {NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";
import {NOT_IN_TREE} from "../node/uiTreeIndex";
import type {UiTreeIndex} from "../node/uiTreeIndex";

export function holdsFocusWithin(tree: UiTreeIndex | undefined, entity: Entity, focused: Entity): boolean {
    if (focused === entity) return true;
    if (focused === NULL_ENTITY || tree === undefined) return false;
    const node = tree.indexOf(entity);
    const focusedNode = tree.indexOf(focused);
    return node !== NOT_IN_TREE && focusedNode > node && focusedNode < tree.subtreeEnd[node];
}

import {NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import {UiListRow} from "./uiListRow";
import {NO_PARENT_INDEX, NOT_IN_TREE, UiTreeIndex} from "../node/uiTreeIndex";

export function listRowUnder(world: World, list: Entity, origin: Entity): Entity {
    const tree = world.resources.tryGet(UiTreeIndex);
    if (tree === undefined) return NULL_ENTITY;
    const entityManager = world.entityManager;
    const listNode = tree.indexOf(list);
    for (let node = tree.indexOf(origin); node !== NOT_IN_TREE && node !== NO_PARENT_INDEX && node !== listNode; node = tree.parentIndex[node]) {
        const entity = tree.entities[node];
        if (entityManager.getComponent<UiListRow>(entity, UiListRow)?.list === list) return entity;
    }
    return NULL_ENTITY;
}

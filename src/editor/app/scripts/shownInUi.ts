import type {Entity, World} from "@jsengine/engine/core";
import {NOT_IN_TREE, UiTreeIndex} from "@jsengine/engine/ui";

export function shownInUi(world: World, entity: Entity): boolean {
    const tree = world.resources.tryGet(UiTreeIndex);
    return tree !== undefined && tree.indexOf(entity) !== NOT_IN_TREE;
}

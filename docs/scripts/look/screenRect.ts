import type {Entity, World} from "@jsengine/engine/core";
import {NOT_IN_TREE, UiRect, UiTreeIndex} from "@jsengine/engine/ui";
import type {ShellArea} from "../shell/shellLayout";

const UNSCALED = 1;

export function screenRectOf(world: World, entity: Entity): ShellArea {
    const tree = world.resources.get(UiTreeIndex), node = tree.indexOf(entity);
    const {x, y, width, height} = world.entityManager.getComponent<UiRect>(entity, UiRect)!;
    const scale = node === NOT_IN_TREE ? UNSCALED : tree.scales[node] / tree.rootScales[0];
    return {x: x * scale, y: y * scale, width: width * scale, height: height * scale};
}

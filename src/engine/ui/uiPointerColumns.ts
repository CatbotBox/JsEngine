import type {Entity, World} from "../core";
import {devicePosition} from "./uiPointerNodes";
import {UiScaleSnapping} from "./uiScaleSnapping";
import {snappedUiEdge} from "./uiSnapping";
import {NOT_IN_TREE, UiTreeIndex} from "./uiTreeIndex";

const DEFAULT_SCALE = 1;

export function pointerColumnsFrom(world: World, entity: Entity, leftUnits: number, pointerX: number): number {
    const resources = world.resources;
    const tree = resources.tryGet(UiTreeIndex);
    const node = tree?.indexOf(entity) ?? NOT_IN_TREE;
    const scale = node === NOT_IN_TREE ? DEFAULT_SCALE : tree!.rootScaleOf(node);
    const unitX = resources.getOrCreate(UiScaleSnapping).deviceUnitsPerUiUnitX(scale);
    return (devicePosition(pointerX, unitX) - snappedUiEdge(leftUnits, unitX)) / unitX;
}

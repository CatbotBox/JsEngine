import {ComponentType} from "../core/componentType";
import type {Entity} from "../core/entity";
import {getOwner} from "../core/ownership";
import type {World} from "../core/world";
import {Children} from "./children";

const CHILDREN_TYPE = ComponentType.of(Children);
const NO_CHILDREN: readonly Entity[] = [];

export function listedChildrenOf(world: World, parent: Entity): readonly Entity[] {
    const archetype = getOwner(world, parent);
    const column = archetype?.getColumn(CHILDREN_TYPE);
    if (archetype === undefined || column === undefined) return NO_CHILDREN;
    return (column.get(archetype.getIndexOfEntity(parent)!) as Children).children;
}

export function listChildReturningListed(world: World, parent: Entity, child: Entity, siblingIndexOrLast: number | undefined): boolean {
    const archetype = getOwner(world, parent);
    const column = archetype?.getColumn(CHILDREN_TYPE);
    if (archetype === undefined || column === undefined) return false;
    const row = archetype.getIndexOfEntity(parent)!;
    const children = column.get(row) as Children;
    if (siblingIndexOrLast === undefined) {
        if (children.has(child)) return true;
        children.addChild(child);
    } else {
        children.insertChild(child, siblingIndexOrLast);
    }
    column.markBlockAt(row, world.changeStamps.current);
    return true;
}

export function unlistChild(world: World, parent: Entity, child: Entity): void {
    const archetype = getOwner(world, parent);
    const column = archetype?.getColumn(CHILDREN_TYPE);
    if (archetype === undefined || column === undefined) return;
    const row = archetype.getIndexOfEntity(parent)!;
    const children = column.get(row) as Children;
    if (!children.has(child)) return;
    children.removeChildKeepingOrder(child);
    column.markBlockAt(row, world.changeStamps.current);
}

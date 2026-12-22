import {EntityManager} from "../core/entityManager";
import type {Entity} from "../core/entity";
import type {EntityWriteOptions} from "../core/entityWriteOptions";
import type {World} from "../core/world";
import {listedChildrenOf} from "./childrenLists";
import {Parent} from "./parent";

export function setParent(writer: EntityWriteOptions, child: Entity, parent: Entity, siblingIndex?: number): void {
    const link = new Parent(parent, siblingIndex);
    if (writer instanceof EntityManager && !writer.hasComponent(child, Parent)) writer.addComponent(child, link);
    else writer.setComponent(child, link);
}

export function clearParent(writer: EntityWriteOptions, child: Entity): void {
    writer.removeComponent(child, Parent);
}

export function descendantsOf(world: World, root: Entity): Entity[] {
    const entityManager = world.entityManager;
    const descendants: Entity[] = [];
    const seen = new Set<Entity>([root]);
    for (let next = -1; next < descendants.length; next++) {
        const children = listedChildrenOf(world, next < 0 ? root : descendants[next]);
        for (let i = 0; i < children.length; i++) {
            const child = children[i];
            if (seen.has(child) || !entityManager.exists(child)) continue;
            seen.add(child);
            descendants.push(child);
        }
    }
    return descendants;
}

export function destroyWithDescendants(world: World, writer: EntityWriteOptions, root: Entity): void {
    const descendants = descendantsOf(world, root);
    writer.destroyEntity(root);
    for (let i = 0; i < descendants.length; i++) writer.destroyEntity(descendants[i]);
}

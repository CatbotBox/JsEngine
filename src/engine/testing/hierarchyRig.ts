import type {Component} from "../core/component";
import type {Entity} from "../core/entity";
import type {EntityManager} from "../core/entityManager";
import {World} from "../core/world";
import {Vec} from "../math/types/vec";
import {Children} from "../translation/children";
import {LocalPosition} from "../translation/localPosition";
import {LocalToWorld} from "../translation/localToWorld";
import {LocalToWorldSystem} from "../translation/localToWorldSystem";
import {Parent} from "../translation/parent";
import {MemoryPlatform} from "./memoryPlatform";

const SETTLE_TICKS = 8;

export interface HierarchyWorld {
    readonly world: World;
    readonly em: EntityManager;

    tick(ticks?: number): void;
}

export function hierarchyWorld(): HierarchyWorld {
    const world = new World({platform: new MemoryPlatform()});
    world.getOrCreateSystem(LocalToWorldSystem);
    return {
        world,
        em: world.entityManager,
        tick: (ticks = SETTLE_TICKS) => {
            for (let i = 0; i < ticks; i++) world.step();
        },
    };
}

export function node(em: EntityManager, name: string, parentOrNull: Entity | null = null, x: number = 0): Entity {
    const components: Component[] = [new LocalPosition(x, 0, 0), new LocalToWorld()];
    if (parentOrNull !== null) components.push(new Parent(parentOrNull));
    return em.createEntity(name, components);
}

export function childrenOf(em: EntityManager, parent: Entity): Entity[] {
    return [...em.getComponent<Children>(parent, Children)?.children ?? []];
}

export function parentOf(em: EntityManager, child: Entity): Entity | undefined {
    return em.getComponent<Parent>(child, Parent)?.entity;
}

export function worldX(em: EntityManager, entity: Entity): number {
    return Vec.x(em.getComponent<LocalToWorld>(entity, LocalToWorld)!.position);
}

export function moveTo(em: EntityManager, entity: Entity, x: number): void {
    em.getComponent<LocalPosition>(entity, LocalPosition)!.x = x;
}

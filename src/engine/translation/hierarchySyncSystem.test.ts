import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "../core/world";
import {RootSystemGroup} from "../core/rootSystemGroup";
import type {Component} from "../core/component";
import type {Entity} from "../core/entity";
import type {EntityManager} from "../core/entityManager";
import {Vec} from "../math/types/vec";
import {LocalPosition} from "./localPosition";
import {LocalToWorld} from "./localToWorld";
import {Parent, ParentTransform} from "./parent";
import {Children} from "./children";
import {TranslationSystemGroup} from "./translationSystemGroup";
import {LocalToWorldSystem} from "./localToWorldSystem";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";

const SETTLE_TICKS = 8;
const ONE_TICK = 1;
const ROOT = null;

type Reparenter = (em: EntityManager, child: Entity, parent: Entity) => void;

const REPARENTERS: [string, Reparenter][] = [
    ["replacing Parent", (em, child, parent) => em.setComponent(child, new Parent(parent))],
    ["writing parent.entity", (em, child, parent) => {
        em.getComponent<Parent>(child, Parent)!.entity = parent;
    }],
];

function makeWorld() {
    const world = new World({platform: new MemoryPlatform()});
    world.getOrCreateSystem(TranslationSystemGroup);
    world.getOrCreateSystem(LocalToWorldSystem);
    return {root: world.getOrCreateSystem(RootSystemGroup), em: world.entityManager};
}

function tick(root: RootSystemGroup, n = SETTLE_TICKS) {
    for (let i = 0; i < n; i++) root.update();
}

function spawn(em: EntityManager, name: string, x: number, parentOrNull: Entity | null): Entity {
    const components: Component[] = [new LocalPosition(x, 0, 0), new LocalToWorld()];
    if (parentOrNull !== null) components.push(new Parent(parentOrNull));
    return em.createEntity(name, components);
}

const worldX = (em: EntityManager, entity: Entity) => Vec.x(em.getComponent<LocalToWorld>(entity, LocalToWorld)!.position);
const childrenOf = (em: EntityManager, parent: Entity) => [...em.getComponent<Children>(parent, Children)?.children ?? []];
const parentOf = (em: EntityManager, child: Entity) => em.getComponent<Parent>(child, Parent)?.entity;
const moveTo = (em: EntityManager, entity: Entity, x: number) => em.getComponent<LocalPosition>(entity, LocalPosition)!.x = x;
const commandBufferOf = (em: EntityManager) => em.world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();

describe("re-parenting", () => {
    for (const [route, reparent] of REPARENTERS) {
        test(`${route} moves the child under the new parent, and only that parent moves it`, () => {
            const {root, em} = makeWorld();
            const old = spawn(em, "old", 10, ROOT), next = spawn(em, "next", 100, ROOT);
            const child = spawn(em, "child", 1, old);
            tick(root);

            reparent(em, child, next);
            tick(root);
            expect(parentOf(em, child)).toBe(next);
            expect(childrenOf(em, old)).toEqual([]);
            expect(childrenOf(em, next)).toEqual([child]);
            expect(worldX(em, child)).toBe(101);

            moveTo(em, next, 200);
            moveTo(em, old, 50);
            tick(root);
            expect(worldX(em, child)).toBe(201);
        });

        test(`${route} onto a parent with children follows it in the same tick and keeps those children`, () => {
            const {root, em} = makeWorld();
            const old = spawn(em, "old", 10, ROOT), next = spawn(em, "next", 100, ROOT);
            const sibling = spawn(em, "sibling", 2, next), child = spawn(em, "child", 1, old);
            tick(root);

            reparent(em, child, next);
            tick(root, ONE_TICK);
            expect(worldX(em, child)).toBe(101);
            expect(childrenOf(em, next)).toEqual([sibling, child]);
            expect(childrenOf(em, old)).toEqual([]);
        });

        test(`${route} twice across ticks leaves the child under the last parent only`, () => {
            const {root, em} = makeWorld();
            const old = spawn(em, "old", 10, ROOT), first = spawn(em, "first", 100, ROOT), second = spawn(em, "second", 1000, ROOT);
            const child = spawn(em, "child", 1, old);
            tick(root);

            reparent(em, child, first);
            tick(root);
            reparent(em, child, second);
            tick(root);
            expect([childrenOf(em, old), childrenOf(em, first), childrenOf(em, second)]).toEqual([[], [], [child]]);
            expect(worldX(em, child)).toBe(1001);
        });

        test(`${route} in the tick the child was created lists it under the new parent only`, () => {
            const {root, em} = makeWorld();
            const old = spawn(em, "old", 10, ROOT), next = spawn(em, "next", 100, ROOT);
            const child = spawn(em, "child", 1, old);
            reparent(em, child, next);
            tick(root);

            expect(childrenOf(em, old)).toEqual([]);
            expect(childrenOf(em, next)).toEqual([child]);
            expect(worldX(em, child)).toBe(101);
        });
    }

    test("moving a child out keeps the order of the siblings it leaves", () => {
        const {root, em} = makeWorld();
        const old = spawn(em, "old", 0, ROOT), next = spawn(em, "next", 0, ROOT);
        const [a, b, c] = ["a", "b", "c"].map(name => spawn(em, name, 0, old));
        tick(root);

        em.setComponent(b, new Parent(next));
        tick(root);
        expect(childrenOf(em, old)).toEqual([a, c]);
    });

    test("children whose parent.entity is written to an entity without Children are all listed under it", () => {
        const {root, em} = makeWorld();
        const old = spawn(em, "old", 10, ROOT), next = spawn(em, "next", 100, ROOT);
        const kids = [1, 2, 3].map(x => spawn(em, "kid" + x, x, old));
        tick(root);

        for (const kid of kids) em.getComponent<Parent>(kid, Parent)!.entity = next;
        tick(root);
        expect(childrenOf(em, next).sort()).toEqual([...kids].sort());
        expect(childrenOf(em, old)).toEqual([]);
        expect(kids.map(kid => worldX(em, kid))).toEqual([101, 102, 103]);
    });
});

describe("parent-side authoring", () => {
    test("an unparented entity added to Children gets Parent", () => {
        const {root, em} = makeWorld();
        const parent = spawn(em, "parent", 10, ROOT), child = spawn(em, "child", 1, ROOT);
        em.addComponent(parent, new Children());
        tick(root);

        em.getComponent<Children>(parent, Children)!.addChild(child);
        tick(root);
        expect(parentOf(em, child)).toBe(parent);
        expect(worldX(em, child)).toBe(11);
    });

    test("a child listed by a parent its Parent does not name is dropped from that list and keeps its Parent", () => {
        const {root, em} = makeWorld();
        const owner = spawn(em, "owner", 10, ROOT), claimant = spawn(em, "claimant", 100, ROOT);
        const child = spawn(em, "child", 1, owner);
        em.addComponent(claimant, new Children());
        tick(root);

        em.getComponent<Children>(claimant, Children)!.addChild(child);
        tick(root);
        expect(childrenOf(em, claimant)).toEqual([]);
        expect(childrenOf(em, owner)).toEqual([child]);
        expect(parentOf(em, child)).toBe(owner);
        expect(worldX(em, child)).toBe(11);
    });

    test("a child unlisted with Parent and ParentTransform removed, then listed again by hand, is adopted and follows the parent", () => {
        const {root, em} = makeWorld();
        const parent = spawn(em, "parent", 10, ROOT), child = spawn(em, "child", 1, parent);
        tick(root);

        em.removeComponent(child, Parent);
        em.removeComponent(child, ParentTransform);
        em.getComponent<Children>(parent, Children)!.removeChildKeepingOrder(child);
        tick(root);

        em.getComponent<Children>(parent, Children)!.addChild(child);
        tick(root);
        expect(parentOf(em, child)).toBe(parent);
        expect(childrenOf(em, parent)).toEqual([child]);

        moveTo(em, parent, 50);
        tick(root);
        expect(worldX(em, child)).toBe(51);
    });
});

describe("re-adding Parent through the command buffer", () => {
    test("queued before translation, after Parent was removed, keeps ParentTransform and follows the parent", () => {
        const {root, em} = makeWorld();
        const parent = spawn(em, "parent", 10, ROOT), child = spawn(em, "child", 1, parent);
        tick(root);

        em.removeComponent(child, Parent);
        commandBufferOf(em).addComponent(child, new Parent(parent));
        tick(root);
        expect(em.hasComponent(child, ParentTransform)).toBe(true);
        expect(parentOf(em, child)).toBe(parent);
        expect(childrenOf(em, parent)).toEqual([child]);

        moveTo(em, parent, 50);
        tick(root);
        expect(worldX(em, child)).toBe(51);
    });

    test("queued before translation under a different parent keeps ParentTransform and follows only the new parent", () => {
        const {root, em} = makeWorld();
        const old = spawn(em, "old", 10, ROOT), next = spawn(em, "next", 100, ROOT);
        const child = spawn(em, "child", 1, old);
        tick(root);

        em.removeComponent(child, Parent);
        commandBufferOf(em).addComponent(child, new Parent(next));
        tick(root);
        expect(em.hasComponent(child, ParentTransform)).toBe(true);
        expect(parentOf(em, child)).toBe(next);
        expect([childrenOf(em, old), childrenOf(em, next)]).toEqual([[], [child]]);
        expect(worldX(em, child)).toBe(101);

        moveTo(em, next, 200);
        moveTo(em, old, 50);
        tick(root);
        expect(worldX(em, child)).toBe(201);
    });

    test("queued after translation detached the child keeps the world-space locals and follows the parent", () => {
        const {root, em} = makeWorld();
        const parent = spawn(em, "parent", 10, ROOT), child = spawn(em, "child", 1, parent);
        tick(root);

        em.removeComponent(child, Parent);
        em.world.getOrCreateSystem(TranslationSystemGroup).update();
        commandBufferOf(em).addComponent(child, new Parent(parent));
        em.world.getOrCreateSystem(EntityCommandBufferSystem).update();
        tick(root);
        expect(em.hasComponent(child, ParentTransform)).toBe(true);
        expect(parentOf(em, child)).toBe(parent);
        expect(childrenOf(em, parent)).toEqual([child]);
        expect(em.getComponent<LocalPosition>(child, LocalPosition)!.x).toBe(11);

        moveTo(em, parent, 50);
        tick(root);
        expect(worldX(em, child)).toBe(61);
    });

    test("queued as a replacement in the tick the old parent is destroyed moves the child under the new parent", () => {
        const {root, em} = makeWorld();
        const grandparent = spawn(em, "grandparent", 100, ROOT), parent = spawn(em, "parent", 10, grandparent);
        const child = spawn(em, "child", 1, parent), grandchild = spawn(em, "grandchild", 2, child);
        tick(root);

        em.destroyEntity(parent);
        commandBufferOf(em).setComponent(child, new Parent(grandparent));
        tick(root);
        expect(em.hasComponent(child, ParentTransform)).toBe(true);
        expect(parentOf(em, child)).toBe(grandparent);
        expect(childrenOf(em, grandparent)).toEqual([child]);
        expect([worldX(em, child), worldX(em, grandchild)]).toEqual([101, 103]);

        moveTo(em, grandparent, 200);
        tick(root);
        expect([worldX(em, child), worldX(em, grandchild)]).toEqual([201, 203]);
    });
});

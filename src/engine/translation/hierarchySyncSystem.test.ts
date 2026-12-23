import {describe, expect, test} from "../testing/harness";
import {childrenOf, hierarchyWorld, moveTo, node, parentOf, worldX} from "../testing/hierarchyRig";
import type {Entity} from "../core/entity";
import type {EntityManager} from "../core/entityManager";
import {LocalPosition} from "./localPosition";
import {Parent, ParentTransform} from "./parent";
import {Children} from "./children";
import {TranslationSystemGroup} from "./translationSystemGroup";
import {commandBufferOf, EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";

const ONE_TICK = 1;
const ROOT = null;

type Reparenter = (em: EntityManager, child: Entity, parent: Entity) => void;

const REPARENTERS: [string, Reparenter][] = [
    ["replacing Parent", (em, child, parent) => em.setComponent(child, new Parent(parent))],
    ["writing parent.entity", (em, child, parent) => {
        em.getComponent<Parent>(child, Parent)!.entity = parent;
    }],
];

describe("re-parenting", () => {
    for (const [route, reparent] of REPARENTERS) {
        test(`${route} moves the child under the new parent in the same tick, keeping that one's children, and only the new parent moves it`, () => {
            const {tick, em} = hierarchyWorld();
            const old = node(em, "old", ROOT, 10), next = node(em, "next", ROOT, 100), last = node(em, "last", ROOT, 1000);
            const sibling = node(em, "sibling", next, 2), child = node(em, "child", old, 1);
            tick();

            reparent(em, child, next);
            tick(ONE_TICK);
            expect([worldX(em, child), parentOf(em, child)]).toEqual([101, next]);
            expect([childrenOf(em, old), childrenOf(em, next)]).toEqual([[], [sibling, child]]);
            moveTo(em, next, 200);
            moveTo(em, old, 50);
            tick();
            expect(worldX(em, child)).toBe(201);

            reparent(em, child, last);
            tick();
            expect([childrenOf(em, old), childrenOf(em, next), childrenOf(em, last)]).toEqual([[], [sibling], [child]]);
            expect(worldX(em, child)).toBe(1001);
        });

        test(`${route} in the tick the child was created lists it under the new parent only`, () => {
            const {tick, em} = hierarchyWorld();
            const old = node(em, "old", ROOT, 10), next = node(em, "next", ROOT, 100);
            const child = node(em, "child", old, 1);
            reparent(em, child, next);
            tick();
            expect([childrenOf(em, old), childrenOf(em, next), worldX(em, child)]).toEqual([[], [child], 101]);
        });
    }

    test("children whose parent.entity is written to an entity without Children are all listed under it", () => {
        const {world, tick, em} = hierarchyWorld();
        const old = node(em, "old", ROOT, 10), next = node(em, "next", ROOT, 100);
        const kids = [1, 2, 3].map(x => node(em, "kid" + x, old, x));
        tick();

        for (const kid of kids) em.getComponent<Parent>(kid, Parent)!.entity = next;
        tick();
        expect(childrenOf(em, next).sort()).toEqual([...kids].sort());
        expect(childrenOf(em, old)).toEqual([]);
        expect(kids.map(kid => worldX(em, kid))).toEqual([101, 102, 103]);
    });
});

describe("parent-side authoring", () => {
    test("an unparented entity added to Children gets Parent", () => {
        const {world, tick, em} = hierarchyWorld();
        const parent = node(em, "parent", ROOT, 10), child = node(em, "child", ROOT, 1);
        em.addComponent(parent, new Children());
        tick();

        em.getComponent<Children>(parent, Children)!.addChild(child);
        tick();
        expect(parentOf(em, child)).toBe(parent);
        expect(worldX(em, child)).toBe(11);
    });

    test("a child listed by a parent its Parent does not name is dropped from that list and keeps its Parent", () => {
        const {world, tick, em} = hierarchyWorld();
        const owner = node(em, "owner", ROOT, 10), claimant = node(em, "claimant", ROOT, 100);
        const child = node(em, "child", owner, 1);
        em.addComponent(claimant, new Children());
        tick();

        em.getComponent<Children>(claimant, Children)!.addChild(child);
        tick();
        expect(childrenOf(em, claimant)).toEqual([]);
        expect(childrenOf(em, owner)).toEqual([child]);
        expect(parentOf(em, child)).toBe(owner);
        expect(worldX(em, child)).toBe(11);
    });

    test("a child unlisted with Parent and ParentTransform removed, then listed again by hand, is adopted and follows the parent", () => {
        const {world, tick, em} = hierarchyWorld();
        const parent = node(em, "parent", ROOT, 10), child = node(em, "child", parent, 1);
        tick();

        em.removeComponent(child, Parent);
        em.removeComponent(child, ParentTransform);
        em.getComponent<Children>(parent, Children)!.removeChildKeepingOrder(child);
        tick();

        em.getComponent<Children>(parent, Children)!.addChild(child);
        tick();
        expect(parentOf(em, child)).toBe(parent);
        expect(childrenOf(em, parent)).toEqual([child]);

        moveTo(em, parent, 50);
        tick();
        expect(worldX(em, child)).toBe(51);
    });
});

describe("re-adding Parent through the command buffer", () => {
    test("queued before translation under a different parent keeps ParentTransform and follows only the new parent", () => {
        const {world, tick, em} = hierarchyWorld();
        const old = node(em, "old", ROOT, 10), next = node(em, "next", ROOT, 100);
        const child = node(em, "child", old, 1);
        tick();

        em.removeComponent(child, Parent);
        commandBufferOf(world).addComponent(child, new Parent(next));
        tick();
        expect(em.hasComponent(child, ParentTransform)).toBe(true);
        expect(parentOf(em, child)).toBe(next);
        expect([childrenOf(em, old), childrenOf(em, next)]).toEqual([[], [child]]);
        expect(worldX(em, child)).toBe(101);

        moveTo(em, next, 200);
        moveTo(em, old, 50);
        tick();
        expect(worldX(em, child)).toBe(201);
    });

    test("queued after translation detached the child keeps the world-space locals and follows the parent", () => {
        const {world, tick, em} = hierarchyWorld();
        const parent = node(em, "parent", ROOT, 10), child = node(em, "child", parent, 1);
        tick();

        em.removeComponent(child, Parent);
        world.getOrCreateSystem(TranslationSystemGroup).update();
        commandBufferOf(world).addComponent(child, new Parent(parent));
        world.getOrCreateSystem(EntityCommandBufferSystem).update();
        tick();
        expect(em.hasComponent(child, ParentTransform)).toBe(true);
        expect(parentOf(em, child)).toBe(parent);
        expect(childrenOf(em, parent)).toEqual([child]);
        expect(em.getComponent<LocalPosition>(child, LocalPosition)!.x).toBe(11);

        moveTo(em, parent, 50);
        tick();
        expect(worldX(em, child)).toBe(61);
    });

    test("queued as a replacement in the tick the old parent is destroyed moves the child under the new parent", () => {
        const {world, tick, em} = hierarchyWorld();
        const grandparent = node(em, "grandparent", ROOT, 100), parent = node(em, "parent", grandparent, 10);
        const child = node(em, "child", parent, 1), grandchild = node(em, "grandchild", child, 2);
        tick();

        em.destroyEntity(parent);
        commandBufferOf(world).setComponent(child, new Parent(grandparent));
        tick();
        expect(em.hasComponent(child, ParentTransform)).toBe(true);
        expect(parentOf(em, child)).toBe(grandparent);
        expect(childrenOf(em, grandparent)).toEqual([child]);
        expect([worldX(em, child), worldX(em, grandchild)]).toEqual([101, 103]);

        moveTo(em, grandparent, 200);
        tick();
        expect([worldX(em, child), worldX(em, grandchild)]).toEqual([201, 203]);
    });
});

import {describe, expect, test} from "../testing/harness";
import {childrenOf, hierarchyWorld, node, parentOf} from "../testing/hierarchyRig";
import {EntityCommandBuffer} from "../core/entityCommandBuffer";
import {LocalPosition} from "./localPosition";
import {Parent, ParentTransform} from "./parent";
import {clearParent, descendantsOf, destroyWithDescendants, setParent} from "./hierarchy";

const FIRST_PLACE = 0;
const SECOND_PLACE = 1;

describe("setParent", () => {
    test("through the entity manager gives a root a Parent and lists it at once, last or at the sibling index asked for", () => {
        const {em} = hierarchyWorld();
        const parent = node(em, "parent");
        const [a, b, c] = ["a", "b", "c"].map(name => node(em, name));
        setParent(em, a, parent);
        setParent(em, b, parent);
        setParent(em, c, parent, FIRST_PLACE);
        expect(childrenOf(em, parent)).toEqual([c, a, b]);
        expect(em.hasComponent(c, ParentTransform)).toBe(true);
    });

    test("through the entity manager moves a child from its old parent's list to the new one at once", () => {
        const {em} = hierarchyWorld();
        const old = node(em, "old"), next = node(em, "next");
        const [a, b] = ["a", "b"].map(name => node(em, name, old));
        const sibling = node(em, "sibling", next);
        setParent(em, a, next, FIRST_PLACE);
        expect([childrenOf(em, old), childrenOf(em, next)]).toEqual([[b], [a, sibling]]);
        expect(parentOf(em, a)).toBe(next);
    });

    test("with the child's own parent and a sibling index moves it within the list", () => {
        const {em} = hierarchyWorld();
        const parent = node(em, "parent");
        const [a, b, c] = ["a", "b", "c"].map(name => node(em, name, parent));
        setParent(em, c, parent, SECOND_PLACE);
        expect(childrenOf(em, parent)).toEqual([a, c, b]);
        setParent(em, a, parent);
        expect(childrenOf(em, parent)).toEqual([a, c, b]);
    });

    test("through a command buffer changes nothing until playback, then lists the child, whether it had a Parent, or was created in the same buffer, or not", () => {
        const {em} = hierarchyWorld();
        const old = node(em, "old"), next = node(em, "next");
        const moved = node(em, "moved", old), root = node(em, "root");
        const buffer = new EntityCommandBuffer();
        const created = buffer.createEntity("created", [new LocalPosition()]);
        const underCreated = [0, 1].map(i => buffer.createEntity(`underCreated${i}`, [new LocalPosition(), new Parent(created)]));
        setParent(buffer, created, next);
        setParent(buffer, moved, next);
        setParent(buffer, root, next, FIRST_PLACE);
        expect([childrenOf(em, old), childrenOf(em, next)]).toEqual([[moved], []]);
        buffer.playback(em);
        expect([childrenOf(em, old), childrenOf(em, next), childrenOf(em, created)]).toEqual([[], [root, created, moved], underCreated]);
        expect(em.hasComponent(root, ParentTransform)).toBe(true);
    });
});

describe("clearParent", () => {
    test("takes the child out of its parent's list at once through the entity manager, and at playback through a command buffer", () => {
        const {em} = hierarchyWorld();
        const parent = node(em, "parent");
        const [a, b, c] = ["a", "b", "c"].map(name => node(em, name, parent));
        clearParent(em, b);
        expect(childrenOf(em, parent)).toEqual([a, c]);
        expect(em.hasComponent(b, Parent)).toBe(false);
        const buffer = new EntityCommandBuffer();
        clearParent(buffer, a);
        expect(childrenOf(em, parent)).toEqual([a, c]);
        buffer.playback(em);
        expect(childrenOf(em, parent)).toEqual([c]);
    });
});

describe("descendantsOf", () => {
    test("lists every child, then every grandchild, in list order and without the root", () => {
        const {world, em} = hierarchyWorld();
        const root = node(em, "root");
        const [a, b] = ["a", "b"].map(name => node(em, name, root));
        const underB = node(em, "underB", b), underA = node(em, "underA", a);
        const deep = node(em, "deep", underB);
        setParent(em, b, root, FIRST_PLACE);
        expect(descendantsOf(world, root)).toEqual([b, a, underB, underA, deep]);
        expect(descendantsOf(world, deep)).toEqual([]);
    });
});

describe("destroyWithDescendants", () => {
    test("through the entity manager deletes the root and everything under it, a child added the same frame included, and leaves the root's parent listing the rest", () => {
        const {world, em} = hierarchyWorld();
        const keeper = node(em, "keeper");
        const root = node(em, "root", keeper), sibling = node(em, "sibling", keeper);
        const child = node(em, "child", root);
        const grandchild = node(em, "grandchild", child);
        const addedThisFrame = node(em, "addedThisFrame");
        setParent(em, addedThisFrame, child);
        destroyWithDescendants(world, em, root);
        for (const doomed of [root, child, grandchild, addedThisFrame]) expect(em.exists(doomed)).toBe(false);
        expect(childrenOf(em, keeper)).toEqual([sibling]);
    });

    test("through a command buffer deletes them all at playback, a child added the same frame included", () => {
        const {world, em} = hierarchyWorld();
        const keeper = node(em, "keeper");
        const root = node(em, "root", keeper);
        const child = node(em, "child", root);
        const addedThisFrame = node(em, "addedThisFrame", child);
        const buffer = new EntityCommandBuffer();
        destroyWithDescendants(world, buffer, root);
        expect([em.exists(root), em.exists(child), em.exists(addedThisFrame)]).toEqual([true, true, true]);
        buffer.playback(em);
        expect([em.exists(root), em.exists(child), em.exists(addedThisFrame)]).toEqual([false, false, false]);
        expect(childrenOf(em, keeper)).toEqual([]);
    });
});

import {describe, expect, test} from "../testing/harness";
import {childrenOf, hierarchyWorld, node, worldX} from "../testing/hierarchyRig";
import type {World} from "../core/world";
import {Vec, Vec4} from "../math/types/vec";
import {Quaternions} from "../math/quaternions";
import {LocalPosition} from "./localPosition";
import {LocalToWorld} from "./localToWorld";
import {Parent, ParentTransform} from "./parent";
import {LocalRotation} from "./localRotation";
import {LocalScale} from "./localScale";
import {Component} from "../core/component";
import {commandBufferOf} from "../core/entityCommandBufferSystem";
import type {EntityManager} from "../core/entityManager";
import {Children} from "./children";
import type {Entity} from "../core/entity";

describe("transform hierarchy", () => {
    test("children inherit the parent transform, and follow a parent handle taken before its first child", () => {
        const {tick, em} = hierarchyWorld();
        const parent = node(em, "parent", null, 10);
        const parentPosition = em.getComponent<LocalPosition>(parent, LocalPosition)!;
        const kids = [1, 2, 3].map(x => node(em, `child${x}`, parent, x));
        tick();
        expect(kids.map(kid => worldX(em, kid))).toEqual([11, 12, 13]);

        parentPosition.x = 100;
        tick();
        expect(kids.map(kid => worldX(em, kid))).toEqual([101, 102, 103]);
    });

    test("Children swap-remove keeps the other entries, and adds stay unique", () => {
        const {em} = hierarchyWorld();
        const a = em.createEntity("a"), b = em.createEntity("b"), c = em.createEntity("c");
        const children = new Children(a, b, c);
        expect(children.children.length).toBe(3);

        children.removeChild(b);
        expect(children.children.length).toBe(2);
        expect(children.has(a)).toBe(true);
        expect(children.has(c)).toBe(true);
        expect(children.has(b)).toBe(false);

        children.addChild(a);
        expect(children.children.length).toBe(2);

        children.removeChild(a);
        children.removeChild(c);
        expect(children.children.length).toBe(0);
        expect(children.has(c)).toBe(false);
    });
});

class StampTag extends Component {
}

type EntityDestroyer = (world: World, entity: Entity) => void;

const ENTITY_DESTROYERS: [string, EntityDestroyer][] = [
    ["the EntityManager", (world, entity) => world.entityManager.destroyEntity(entity)],
    ["a command buffer", (world, entity) => commandBufferOf(world).destroyEntity(entity)],
];

const PLAYBACK_TICKS = 1;
const ROUNDING_SCALE = 1e5;
const roundedValues = (values: ArrayLike<number>) => Array.from(values).map(v => Math.round(v * ROUNDING_SCALE) / ROUNDING_SCALE + 0);
const quarterTurnAboutZ = () => Quaternions.qFromAxisAngle(Vec.alloc3(0, 0, 1), Math.PI / 2);

function rotatedScaledParentWithChild(em: EntityManager) {
    const turn = Vec.toArray(quarterTurnAboutZ());
    const parent = em.createEntity("parent", [
        new LocalPosition(10, 0, 0),
        new LocalRotation(turn[0], turn[1], turn[2], turn[3]),
        new LocalScale(2, 2, 2),
        new LocalToWorld(),
    ]);
    const child = em.createEntity("child", [new LocalPosition(1, 0, 0), new LocalToWorld(), new Parent(parent)]);
    return {parent, child};
}

function worldMatrixOf(em: EntityManager, entity: Entity): number[] {
    return roundedValues(Vec.toArray(em.getComponent<LocalToWorld>(entity, LocalToWorld)!.matrix));
}

describe("destroying part of a hierarchy", () => {
    for (const [route, destroy] of ENTITY_DESTROYERS) {
        test(`a child whose parent was destroyed through ${route} becomes a root and keeps its world transform`, () => {
            const {world, tick, em} = hierarchyWorld();
            const {parent, child} = rotatedScaledParentWithChild(em);
            tick();
            const worldBefore = worldMatrixOf(em, child);
            expect(roundedValues(Vec.toArray(em.getComponent<LocalToWorld>(child, LocalToWorld)!.position))).toEqual([10, 2, 0]);

            destroy(world, parent);
            tick(PLAYBACK_TICKS);
            expect(em.exists(parent)).toBe(false);
            expect(worldMatrixOf(em, child)).toEqual(worldBefore);

            em.addComponent(child, new StampTag());
            tick();

            expect(em.hasComponent(child, Parent)).toBe(false);
            expect(em.hasComponent(child, ParentTransform)).toBe(false);
            expect(worldMatrixOf(em, child)).toEqual(worldBefore);
            expect(roundedValues(Vec.toArray(em.getComponent<LocalPosition>(child, LocalPosition)!.xyz))).toEqual([10, 2, 0]);
            expect(roundedValues(Vec.toArray(em.getComponent<LocalRotation>(child, LocalRotation)!.xyzw))).toEqual(roundedValues(Vec.toArray(quarterTurnAboutZ())));
            expect(roundedValues(Vec.toArray(em.getComponent<LocalScale>(child, LocalScale)!.xyz))).toEqual([2, 2, 2]);

            em.getComponent<LocalPosition>(child, LocalPosition)!.x = 50;
            tick();
            expect(roundedValues(Vec.toArray(em.getComponent<LocalToWorld>(child, LocalToWorld)!.position))).toEqual([50, 2, 0]);
        });

        test(`a child destroyed through ${route} drops out of its parent's Children without coming back`, () => {
            const {world, tick, em} = hierarchyWorld();
            const parent = em.createEntity("parent", [new LocalPosition(), new LocalToWorld()]);
            const doomed = em.createEntity("doomed", [new LocalPosition(1, 0, 0), new LocalToWorld(), new Parent(parent)]);
            const survivor = em.createEntity("survivor", [new LocalPosition(2, 0, 0), new LocalToWorld(), new Parent(parent)]);
            tick();

            destroy(world, doomed);
            tick(PLAYBACK_TICKS);
            em.addComponent(parent, new StampTag());
            tick();

            expect(em.exists(doomed)).toBe(false);
            expect(em.getComponent<Children>(parent, Children)!.children).toEqual([survivor]);
            expect(em.getComponent<Parent>(survivor, Parent)!.entity).toBe(parent);
        });
    }

    test("the Children of a destroyed parent resurrect neither the parent nor a link to an entity reusing its slot", () => {
        const {world, tick, em} = hierarchyWorld();
        const {parent, child} = rotatedScaledParentWithChild(em);
        tick();

        em.destroyEntity(parent);
        const newcomer = em.createEntity("newcomer", [new LocalPosition(), new LocalToWorld()]);
        em.addComponent(child, new StampTag());
        tick();

        expect(em.exists(parent)).toBe(false);
        expect(em.hasComponent(newcomer, Children)).toBe(false);
        expect(em.hasComponent(child, Parent)).toBe(false);
        expect([...world.entities()].sort()).toEqual([child, newcomer].sort());
    });
});

type ParentRemover = (world: World, child: Entity) => void;

const PARENT_REMOVERS: [string, ParentRemover][] = [
    ["the EntityManager", (world, child) => world.entityManager.removeComponent(child, Parent)],
    ["a command buffer", (world, child) => commandBufferOf(world).removeComponent(child, Parent)],
];

describe("removing Parent", () => {
    for (const [route, removeParent] of PARENT_REMOVERS) {
        test(`removing Parent through ${route} leaves a root at the same world transform, gone from the old Children`, () => {
            const {world, tick, em} = hierarchyWorld();
            const {parent, child} = rotatedScaledParentWithChild(em);
            tick();
            const worldBefore = worldMatrixOf(em, child);

            removeParent(world, child);
            tick();
            expect(em.hasComponent(child, ParentTransform)).toBe(false);
            expect(childrenOf(em, parent)).toEqual([]);
            expect(worldMatrixOf(em, child)).toEqual(worldBefore);
            expect(roundedValues(Vec.toArray(em.getComponent<LocalPosition>(child, LocalPosition)!.xyz))).toEqual([10, 2, 0]);
            expect(roundedValues(Vec.toArray(em.getComponent<LocalRotation>(child, LocalRotation)!.xyzw))).toEqual(roundedValues(Vec.toArray(quarterTurnAboutZ())));
            expect(roundedValues(Vec.toArray(em.getComponent<LocalScale>(child, LocalScale)!.xyz))).toEqual([2, 2, 2]);

            em.getComponent<LocalPosition>(parent, LocalPosition)!.x = 500;
            tick();
            expect(worldMatrixOf(em, child)).toEqual(worldBefore);
        });
    }
});

describe("LocalToWorld normal matrix", () => {
    const rounded = (values: ArrayLike<number>) => Array.from(values).map(v => Math.round(v * 1e6) / 1e6 + 0);

    test("normalMatrix3 of a pure rotation is that rotation", () => {
        const quarterTurnAboutZ = Quaternions.qFromAxisAngle(Vec.alloc3(0, 0, 1), Math.PI / 2);
        const m = LocalToWorld.fromTRS(LocalToWorld.identity(), Vec.alloc3(5, 5, 5), quarterTurnAboutZ, Vec.alloc3(1, 1, 1));
        const n = LocalToWorld.normalMatrix3(m, new Float32Array(9));
        const raw = Vec.toArray(m);
        expect(rounded(n)).toEqual(rounded([raw[0], raw[1], raw[2], raw[4], raw[5], raw[6], raw[8], raw[9], raw[10]]));
    });

    test("normalMatrix3 counter-scales normals so a stretched surface keeps its facing", () => {
        const m = LocalToWorld.fromTRS(LocalToWorld.identity(), Vec.alloc3(0, 0, 0), Vec4.alloc(0, 0, 0, 1), Vec.alloc3(2, 1, 1));
        const n = LocalToWorld.normalMatrix3(m, new Float32Array(9));
        const transform = (x: number, y: number, z: number) => {
            const ox = n[0] * x + n[3] * y + n[6] * z;
            const oy = n[1] * x + n[4] * y + n[7] * z;
            const oz = n[2] * x + n[5] * y + n[8] * z;
            const len = Math.hypot(ox, oy, oz);
            return rounded([ox / len, oy / len, oz / len]);
        };
        expect(transform(1, 0, 0)).toEqual([1, 0, 0]);
        const diagonal = transform(1, 1, 0);
        expect(diagonal[1]).toBeGreaterThan(diagonal[0]);
        expect(diagonal[0] * 2).toBeCloseTo(diagonal[1], 5);
    });
});

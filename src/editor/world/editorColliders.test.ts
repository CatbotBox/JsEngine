import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {World} from "../../engine/core";
import type {Component, Entity} from "../../engine/core";
import {ComponentType} from "../../engine/core/componentType";
import {AABBCollider} from "../../engine/physics/aabbCollider";
import {BoxCollider} from "../../engine/physics/boxCollider";
import {CapsuleCollider} from "../../engine/physics/capsuleCollider";
import {SphereCollider} from "../../engine/physics/sphereCollider";
import {Trigger} from "../../engine/physics/trigger";
import {untrackedComponentOf} from "../../engine/scene";
import {Children} from "../../engine/translation/children";
import {LocalPosition} from "../../engine/translation/localPosition";
import {LocalRotation} from "../../engine/translation/localRotation";
import {LocalScale} from "../../engine/translation/localScale";
import {LocalToWorld} from "../../engine/translation/localToWorld";
import {Parent} from "../../engine/translation/parent";
import type {EditorColliderShape, EditorVec3} from "../editorProtocol";
import {EditorColliders, MAX_COLLIDER_GIZMOS} from "./editorColliders";
import {worldMatrixOf} from "./hierarchyEditing";

const DIGITS = 5;
const DISABLED = false;
const QUARTER_TURN_Z = [0, 0, Math.SQRT1_2, Math.SQRT1_2] as const;
const MISSING_ENTITY = 999_999 as Entity;
const EXTRA_COLLIDERS = 5;

interface Scene {
    world: World;
    root: Entity;
    turned: Entity;
    crate: Entity;
    capsule: Entity;
    trigger: Entity;
    disabled: Entity;
    ember: Entity;
    sibling: Entity;
}

function linkChildren(world: World, parent: Entity, children: readonly Entity[]): void {
    const list = untrackedComponentOf<Children>(world, parent, ComponentType.of(Children))!;
    for (const child of children) list.addChild(child);
}

function child(world: World, name: string, parent: Entity, components: Component[]): Entity {
    return world.entityManager.createEntity(name, [new LocalToWorld(), new Parent(parent), ...components]);
}

function scene(): Scene {
    const world = new World({platform: new MemoryPlatform()});
    const em = world.entityManager;
    const root = em.createEntity("root", [new LocalPosition(1, 2, 3), new LocalScale(2, 3, 1), new LocalToWorld(), new SphereCollider(0.5)]);
    const [qx, qy, qz, qw] = QUARTER_TURN_Z;
    const turned = child(world, "turned", root, [new LocalPosition(1, 0, 0), new LocalRotation(qx, qy, qz, qw), new BoxCollider(1, 2, 0.5)]);
    const crate = child(world, "crate", turned, [new LocalPosition(), new AABBCollider(1, 0.5, 2)]);
    const capsule = child(world, "capsule", root, [new LocalPosition(0, 1, 0), new CapsuleCollider(0.25, 1)]);
    const trigger = child(world, "trigger", root, [new LocalPosition(), new SphereCollider(1), new Trigger()]);
    const disabled = child(world, "disabled", root, [new LocalPosition(), new SphereCollider(1)]);
    const ember = child(world, "ember", disabled, [new LocalPosition(), new SphereCollider(0.1)]);
    const sibling = em.createEntity("sibling", [new LocalPosition(), new LocalToWorld(), new SphereCollider(1)]);
    linkChildren(world, root, [turned, capsule, trigger, disabled]);
    linkChildren(world, turned, [crate]);
    linkChildren(world, disabled, [ember]);
    em.setEnabledState(disabled, DISABLED);
    return {world, root, turned, crate, capsule, trigger, disabled, ember, sibling};
}

function expectVector(actual: EditorVec3, expected: EditorVec3): void {
    actual.forEach((value, axis) => expect(value).toBeCloseTo(expected[axis], DIGITS));
}

function shapeOf(shapes: readonly EditorColliderShape[], entity: Entity): EditorColliderShape {
    const shape = shapes.find(candidate => candidate.entity === entity);
    if (shape === undefined) throw new Error(`No collider shape for entity ${entity}`);
    return shape;
}

describe("editor collider gizmos", () => {
    test("the selection and its descendants give their world collider shapes in pre-order, skipping unselected and disabled colliders", () => {
        const {world, root, turned, crate, capsule, trigger, disabled, ember, sibling} = scene();
        expect(world.entityManager.isEnabled(ember)).toBe(true);
        const shapes = new EditorColliders(world).shapesOf([root], worldMatrixOf);
        expect(shapes.map(shape => shape.entity)).toEqual([root, turned, crate, capsule, trigger, ember]);
        expect(shapes.some(shape => shape.entity === sibling || shape.entity === disabled)).toBe(false);
        expect(shapes.map(shape => shape.trigger)).toEqual([false, false, false, false, true, false]);

        const sphere = shapeOf(shapes, root);
        if (sphere.kind !== "sphere") throw new Error(`Expected a sphere, got ${sphere.kind}`);
        expectVector(sphere.center, [1, 2, 3]);
        expect(sphere.radius).toBeCloseTo(1.5, DIGITS);

        const box = shapeOf(shapes, turned);
        if (box.kind !== "box") throw new Error(`Expected a box, got ${box.kind}`);
        expectVector(box.center, [3, 2, 3]);
        expectVector(box.axes[0], [0, 1, 0]);
        expectVector(box.axes[1], [-1, 0, 0]);
        expectVector(box.axes[2], [0, 0, 1]);
        expectVector(box.halfExtents, [3, 4, 0.5]);

        const aabb = shapeOf(shapes, crate);
        if (aabb.kind !== "box") throw new Error(`Expected a box, got ${aabb.kind}`);
        expectVector(aabb.center, [3, 2, 3]);
        expectVector(aabb.axes[0], [1, 0, 0]);
        expectVector(aabb.axes[1], [0, 1, 0]);
        expectVector(aabb.axes[2], [0, 0, 1]);
        expectVector(aabb.halfExtents, [3, 1, 2]);

        const tube = shapeOf(shapes, capsule);
        if (tube.kind !== "capsule") throw new Error(`Expected a capsule, got ${tube.kind}`);
        expectVector(tube.center, [1, 5, 3]);
        expectVector(tube.axis, [0, 1, 0]);
        expect(tube.halfHeight).toBeCloseTo(3, DIGITS);
        expect(tube.radius).toBeCloseTo(0.5, DIGITS);
    });

    test("an entity reached twice, through a selected ancestor or a repeated handle, appears once at its first visit, and dead handles are skipped", () => {
        const {world, root, turned, crate, capsule, trigger, ember} = scene();
        const shapes = new EditorColliders(world).shapesOf([crate, MISSING_ENTITY, root, crate, root], worldMatrixOf);
        expect(shapes.map(shape => shape.entity)).toEqual([crate, root, turned, capsule, trigger, ember]);
    });

    test("an entity gives one shape per collider component in a fixed order", () => {
        const world = new World({platform: new MemoryPlatform()});
        const entity = world.entityManager.createEntity("all", [new LocalPosition(), new LocalToWorld(), new CapsuleCollider(), new BoxCollider(), new AABBCollider(), new SphereCollider()]);
        const kinds = new EditorColliders(world).shapesOf([entity], worldMatrixOf).map(shape => shape.kind);
        expect(kinds).toEqual(["sphere", "box", "box", "capsule"]);
    });

    test("no more than the gizmo cap of shapes are collected", () => {
        const world = new World({platform: new MemoryPlatform()});
        const entities: Entity[] = [];
        for (let index = 0; index < MAX_COLLIDER_GIZMOS + EXTRA_COLLIDERS; index++) {
            entities.push(world.entityManager.createEntity(`ball ${index}`, [new LocalPosition(index, 0, 0), new LocalToWorld(), new SphereCollider(), new AABBCollider(), new BoxCollider()]));
        }
        const shapes = new EditorColliders(world).shapesOf(entities, worldMatrixOf);
        expect(shapes.length).toBe(MAX_COLLIDER_GIZMOS);
    });
});

import {describe, expect, test} from "../../engine/testing/harness";
import {ENGINE_CATALOG, ENGINE_SYSTEM_LISTS} from "./engineCatalog";

describe("engine system lists", () => {
    test("the lists in order: physics (any collider or PhysicsBody), capsule colliders (CapsuleCollider), rigid bodies (PhysicsBody), angular motion (AngularVelocity), UI input (any interactive UI component)", () => {
        expect(ENGINE_SYSTEM_LISTS).toEqual([
            {source: {entryPoint: "engine/physics", name: "PHYSICS_SYSTEMS"}, broughtBy: ["SphereCollider", "AABBCollider", "BoxCollider", "CapsuleCollider", "PhysicsBody"]},
            {source: {entryPoint: "engine/physics", name: "CAPSULE_COLLIDER_SYSTEMS"}, broughtBy: ["CapsuleCollider"]},
            {source: {entryPoint: "engine/physics", name: "RIGID_BODY_SYSTEMS"}, broughtBy: ["PhysicsBody"]},
            {source: {entryPoint: "engine/motion", name: "ANGULAR_MOTION_SYSTEMS"}, broughtBy: ["AngularVelocity"]},
            {
                source: {entryPoint: "engine/ui", name: "UI_INPUT_SYSTEMS"},
                broughtBy: ["UiInteractable", "UiScroll", "UiFocusable", "UiFocusScope", "UiShortcut", "UiTextField", "UiBlocksGameInput"],
            },
            {source: {entryPoint: "engine/animation", name: "TWEEN_POSITION_SYSTEMS"}, broughtBy: ["TweenPosition"]},
            {source: {entryPoint: "engine/animation", name: "TWEEN_SCALE_SYSTEMS"}, broughtBy: ["TweenScale"]},
            {source: {entryPoint: "engine/animation", name: "TWEEN_ROTATION_SYSTEMS"}, broughtBy: ["TweenRotation"]},
            {source: {entryPoint: "engine/animation", name: "TWEEN_SPRITE_TINT_SYSTEMS"}, broughtBy: ["TweenSpriteTint"]},
            {source: {entryPoint: "engine/animation", name: "TWEEN_SPRITE_OPACITY_SYSTEMS"}, broughtBy: ["TweenSpriteOpacity"]},
        ]);
    });

    test("every name that brings a system list is an engine component the project's code can name", () => {
        const components = new Set(ENGINE_CATALOG.filter(schema => schema.role === "component" && schema.namedByCode).map(schema => schema.name));
        expect(ENGINE_SYSTEM_LISTS.flatMap(list => list.broughtBy).filter(name => !components.has(name))).toEqual([]);
    });
});

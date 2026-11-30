import {describe, expect, test} from "../../engine/testing/harness";
import {ENGINE_CATALOG, ENGINE_SYSTEM_LISTS} from "./engineCatalog";

describe("engine system lists", () => {
    test("the lists in order: physics (any collider or PhysicsBody), capsule colliders (CapsuleCollider), rigid bodies (PhysicsBody), angular motion (AngularVelocity), UI input (any interactive UI component), gamepads (GamepadSettings, or code naming Gamepads)", () => {
        expect(ENGINE_SYSTEM_LISTS).toEqual([
            {source: {entryPoint: "engine/physics", name: "PHYSICS_SYSTEMS"}, broughtBy: ["SphereCollider", "AABBCollider", "BoxCollider", "CapsuleCollider", "PhysicsBody"]},
            {source: {entryPoint: "engine/physics", name: "CAPSULE_COLLIDER_SYSTEMS"}, broughtBy: ["CapsuleCollider"]},
            {source: {entryPoint: "engine/physics", name: "RIGID_BODY_SYSTEMS"}, broughtBy: ["PhysicsBody"]},
            {source: {entryPoint: "engine/motion", name: "ANGULAR_MOTION_SYSTEMS"}, broughtBy: ["AngularVelocity"]},
            {
                source: {entryPoint: "engine/ui", name: "UI_INPUT_SYSTEMS"},
                broughtBy: ["UiInteractable", "UiScroll", "UiFocusable", "UiFocusScope", "UiShortcut", "UiTextField", "UiBlocksGameInput"],
            },
            {source: {entryPoint: "engine/input", name: "GAMEPAD_SYSTEMS"}, broughtBy: ["GamepadSettings"], broughtByClasses: ["Gamepads"]},
        ]);
    });

    test("every name that brings a system list is an engine component or resource the project's code can name", () => {
        const types = new Set(ENGINE_CATALOG.filter(schema => (schema.role === "component" || schema.role === "resource") && schema.namedByCode).map(schema => schema.name));
        expect(ENGINE_SYSTEM_LISTS.flatMap(list => list.broughtBy).filter(name => !types.has(name))).toEqual([]);
    });
});

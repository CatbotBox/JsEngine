import {describe, expect, test} from "../../engine/testing/harness";
import {ENGINE_CATALOG, ENGINE_SYSTEM_LISTS} from "./engineCatalog";

describe("engine system lists", () => {
    test("the physics systems come from engine/physics, brought by any collider or PhysicsBody", () => {
        expect(ENGINE_SYSTEM_LISTS).toEqual([
            {source: {entryPoint: "engine/physics", name: "PHYSICS_SYSTEMS"}, broughtBy: ["SphereCollider", "AABBCollider", "BoxCollider", "PhysicsBody"]},
        ]);
    });

    test("every name that brings a system list is an engine component the project's code can name", () => {
        const components = new Set(ENGINE_CATALOG.filter(schema => schema.role === "component" && schema.namedByCode).map(schema => schema.name));
        expect(ENGINE_SYSTEM_LISTS.flatMap(list => list.broughtBy).filter(name => !components.has(name))).toEqual([]);
    });
});

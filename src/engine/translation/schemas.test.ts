import {describe, expect, test} from "../testing/harness";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {registerEngineComponentSchemas} from "../scene/engineComponentSchemas";

const INTERPOLATED_MARK = {interpolate: true};
const NO_REPLICATION_OPTIONS = {};

describe("transform schemas", () => {
    test("the engine replicates the ghost owner, the teleport count, whether somebody held the interact key, the local transform and how items look only, every transform part interpolated", () => {
        const registry = new ComponentSchemaRegistry();
        registerEngineComponentSchemas(registry);
        const marked: Record<string, unknown> = {};
        for (const schema of registry.schemas) {
            for (const field of schema.fields) if (field.replicated !== undefined) marked[`${schema.name}.${field.key}`] = field.replicated;
        }
        expect(marked).toEqual({
            "GhostOwner.connectionId": NO_REPLICATION_OPTIONS,
            "GhostTeleport.count": NO_REPLICATION_OPTIONS,
            "Interactor.wasHeld": {},
            "LocalPosition.xyz": INTERPOLATED_MARK,
            "LocalRotation.xyzw": INTERPOLATED_MARK,
            "LocalScale.xyz": INTERPOLATED_MARK,
            "ShownItem.count": {},
            "ShownItem.kindIndex": {},
            "ShownWornItems.place0": {},
            "ShownWornItems.place1": {},
            "ShownWornItems.place2": {},
            "ShownWornItems.place3": {},
            "ShownWornItems.place4": {},
            "ShownWornItems.place5": {},
            "ShownWornItems.place6": {},
            "ShownWornItems.place7": {},
        });
    });
});

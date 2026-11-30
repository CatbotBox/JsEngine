import {describe, expect, test} from "../testing/harness";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {registerEngineComponentSchemas} from "../scene/engineComponentSchemas";

const INTERPOLATED_MARK = {interpolate: true};

describe("transform schemas", () => {
    test("the engine replicates the local transform only, every part interpolated", () => {
        const registry = new ComponentSchemaRegistry();
        registerEngineComponentSchemas(registry);
        const marked: Record<string, unknown> = {};
        for (const schema of registry.schemas) {
            for (const field of schema.fields) if (field.replicated !== undefined) marked[`${schema.name}.${field.key}`] = field.replicated;
        }
        expect(marked).toEqual({
            "LocalPosition.xyz": INTERPOLATED_MARK,
            "LocalRotation.xyzw": INTERPOLATED_MARK,
            "LocalScale.xyz": INTERPOLATED_MARK,
        });
    });
});

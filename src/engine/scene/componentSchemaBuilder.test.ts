import {describe, expect, test} from "../testing/harness";
import {Component} from "../core";
import {Vec3} from "../math/types/vec";
import {componentSchema} from "./componentSchemaBuilder";
import {ComponentSchemaRegistry} from "./componentSchemaRegistry";
import {fieldAlias} from "./fieldSchema";
import type {ComponentSchema, ReplicatedFieldOptions} from "./fieldSchema";
import type {Int} from "./fieldTypeAliases";

const STEP = 0.25;
const STEPPED: ReplicatedFieldOptions = {quantizeStep: STEP};
const INTERPOLATED: ReplicatedFieldOptions = {interpolate: true};
const NO_OPTIONS: ReplicatedFieldOptions = {};
const METERS_TYPE_NAME = "Meters";

class Marked extends Component {
    public amount = 0;
    public count: Int = 0;
    public readonly position = Vec3.alloc();
    public tint = 0;
}

function marksOf(schema: ComponentSchema): Record<string, unknown> {
    const marks: Record<string, unknown> = {};
    for (const field of schema.fields) if (field.replicated !== undefined) marks[field.key] = field.replicated;
    return marks;
}

describe("replicated schema fields", () => {
    test("replicated() records its options as given on the field declared just before it, and the mark survives alias resolution", () => {
        const schema = componentSchema(Marked, "Marked").number("amount").replicated().integer("count").vec3("position").replicated(INTERPOLATED)
            .number("tint", {typeName: METERS_TYPE_NAME}).replicated(STEPPED).build();
        expect(marksOf(schema)).toEqual({amount: NO_OPTIONS, position: INTERPOLATED, tint: STEPPED});
        const registry = new ComponentSchemaRegistry();
        registry.registerFieldAlias(METERS_TYPE_NAME, fieldAlias({min: 0}));
        registry.register(schema);
        const registered = registry.byName("Marked")!;
        expect(registered.fields[3].kind === "number" && registered.fields[3].options).toEqual({min: 0});
        expect(marksOf(registered)).toEqual({amount: NO_OPTIONS, position: INTERPOLATED, tint: STEPPED});
    });

    test("replicated() with no field before it throws naming the schema", () => {
        expect(() => componentSchema(Marked, "Marked").replicated()).toThrow("Marked: replicated() needs a field before it");
    });
});

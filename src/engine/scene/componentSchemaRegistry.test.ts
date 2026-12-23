import {describe, expect, test} from "../testing/harness";
import {Component} from "../core";
import {componentSchema} from "./componentSchemaBuilder";
import {ComponentSchemaRegistry} from "./componentSchemaRegistry";
import type {ComponentSchema, FieldSchema} from "./fieldSchema";

class Tunable extends Component {
    public speed: number = 1;
    public label: string = "tunable";

    public get readOnlyTotal(): number {
        return this.speed;
    }
}

class Untouched extends Component {
}

describe("ComponentSchemaRegistry", () => {
    test("a name or a component class registered twice throws", () => {
        const registry = new ComponentSchemaRegistry();
        registry.register(componentSchema(Tunable, "Tunable").number("speed").build());
        expect(() => registry.register(componentSchema(Untouched, "Tunable").build())).toThrow(`a schema named "Tunable" is already registered`);
        expect(() => registry.register(componentSchema(Tunable, "TunableAgain").build())).toThrow(`Tunable is already registered as "Tunable"`);
    });

    const speed: FieldSchema = {key: "speed", kind: "number"};
    const refused: readonly {readonly what: string, readonly schema: Partial<ComponentSchema<Tunable>>, readonly message: string}[] = [
        {what: "unknown field keys, naming every one", schema: {fields: [{key: "sped", kind: "number"}, speed, {key: "lable", kind: "string", nullable: false}]}, message: `unknown fields "sped", "lable"`},
        {what: "a getter without a setter", schema: {fields: [{key: "readOnlyTotal", kind: "number"}]}, message: `field "readOnlyTotal" has a getter but no setter`},
        {what: "a created value that does not fit its kind", schema: {fields: [{key: "label", kind: "vec3"}]}, message: `field "label" does not fit kind "vec3"`},
        {what: "a created value that is no enum member", schema: {fields: [{key: "speed", kind: "enum", members: [{name: "Slow", value: 0}]}]}, message: `field "speed" does not fit kind "enum"`},
        {what: "a field listed twice", schema: {fields: [speed, {key: "speed", kind: "integer"}]}, message: `field "speed" is listed twice`},
        {what: "an unknown kind", schema: {fields: [{key: "speed", kind: "complex"} as unknown as FieldSchema]}, message: `unknown kind "complex"`},
        {what: "an enum without members", schema: {fields: [{key: "speed", kind: "enum", members: []}]}, message: "has no members"},
        {what: "an enum value given twice", schema: {fields: [{key: "speed", kind: "enum", members: [{name: "One", value: 1}, {name: "Uno", value: 1}]}]}, message: "repeats the value 1"},
        {what: "fields on a presenceOnly schema", schema: {fields: [speed], persistence: "presenceOnly"}, message: `is presenceOnly and must not list fields ("speed")`},
        {what: "fields on an implied schema", schema: {fields: [speed], persistence: "implied"}, message: `is implied and must not list fields ("speed")`},
        {what: "create() returning another class", schema: {create: () => new Untouched() as unknown as Tunable}, message: "create() must return a Tunable"},
        {what: "an empty name", schema: {name: ""}, message: "name must be a non-empty string"},
    ];
    for (const {what, schema, message} of refused) {
        test(`refuses ${what}`, () => {
            const registry = new ComponentSchemaRegistry();
            expect(() => registry.register({name: "Broken", ctor: Tunable, persistence: "fields", fields: [], create: () => new Tunable(), ...schema})).toThrow(message);
            expect(registry.schemas).toEqual([]);
        });
    }
});

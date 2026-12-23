import {describe, expect, test} from "../testing/harness";
import {ComponentSchemaRegistry} from "./componentSchemaRegistry";
import {registerEngineComponentSchemas} from "./engineComponentSchemas";
import type {FieldSchema} from "./fieldSchema";
import {encodeFieldValue} from "./fieldValueCodec";
import type {FieldEncodeContext} from "./fieldValueCodec";

const INEXACT_IN_32_BITS = 0.6;
const PLAIN_CONTEXT = {} as FieldEncodeContext;

interface FieldOwnerSchema {
    readonly name: string;
    readonly ctor: new () => object;
    readonly fields: readonly FieldSchema[];
}

function engineSchemas(): readonly FieldOwnerSchema[] {
    const registry = new ComponentSchemaRegistry();
    registerEngineComponentSchemas(registry);
    return [...registry.schemas, ...registry.resourceSchemas] as readonly FieldOwnerSchema[];
}

function savedAfterSetting(schema: FieldOwnerSchema, field: FieldSchema): unknown {
    const owner = new schema.ctor() as Record<string, unknown>;
    owner[field.key] = INEXACT_IN_32_BITS;
    return encodeFieldValue(field, owner[field.key], PLAIN_CONTEXT, field.key);
}

describe("saved numbers", () => {
    test("every number field of the engine's components and resources saves the number it was set to, also when it is held as a 32-bit float", () => {
        const numbers = engineSchemas().flatMap(schema => schema.fields.filter(field => field.kind === "number").map(field => ({name: `${schema.name}.${field.key}`, saved: savedAfterSetting(schema, field)})));
        expect(numbers.some(({name}) => name === "SphereCollider.radiusUnits")).toBe(true);
        expect(numbers.filter(({saved}) => saved !== INEXACT_IN_32_BITS)).toEqual([]);
    });
});

import {describe, expect, test} from "../../engine/testing/harness";
import type {SceneJsonObject} from "../../engine/scene";
import {addSchemaKey, removeSchemaKey, renameSchemaKey, retypeSchemaKey} from "./schemaEdits";
import type {EngineEnumMembers} from "./schemaEdits";
import {SCHEMA_ROOT} from "./schemaStructs";
import type {SchemaDocument} from "./schemaStructs";

const CONFIG_TYPE = "GameConfig";
const NO_TYPES: SceneJsonObject = {};
const ENGINE_ENUMS: EngineEnumMembers = name => name === "UiGlyphSourceKind" ? ["pixelFont", "host"] : undefined;
const WAVES = {keys: ["waves"]};
const CURVE_ENTRY = {typesEntry: "Curve", keys: []};

function documentOf(schema: SceneJsonObject, fields: SceneJsonObject, types: SceneJsonObject = NO_TYPES): SchemaDocument {
    return {type: CONFIG_TYPE, types, schema, fields};
}

describe("adding a schema key", () => {
    test("a root key joins the schema and every value gets its kind default", () => {
        const before = documentOf({speed: "number"}, {speed: 2});
        const after = addSchemaKey(SCHEMA_ROOT, "glyphs", "UiGlyphSourceKind", ENGINE_ENUMS)(before).document;
        expect(after.schema).toEqual({speed: "number", glyphs: "UiGlyphSourceKind"});
        expect(after.fields).toEqual({speed: 2, glyphs: "pixelFont"});
    });

    test("a key added to an inline struct inside a list reaches every element", () => {
        const before = documentOf({waves: [{count: "integer"}]}, {waves: [{count: 1}, {count: 2}]});
        const after = addSchemaKey(WAVES, "tint", "rgb", ENGINE_ENUMS)(before).document;
        expect(after.schema).toEqual({waves: [{count: "integer", tint: "rgb"}]});
        expect(after.fields).toEqual({waves: [{count: 1, tint: "#ffffff"}, {count: 2, tint: "#ffffff"}]});
    });

    test("a key added to a types entry reaches every value of that type, through lists, nullables and other types", () => {
        const types = {Curve: {base: "number"}, Spawn: {share: "Curve"}};
        const schema = {a: "Curve", b: ["Curve"], c: "Curve?", d: "Spawn"};
        const fields = {a: {base: 1}, b: [{base: 2}], c: null, d: {share: {base: 3}}};
        const after = addSchemaKey(CURVE_ENTRY, "max", "number", ENGINE_ENUMS)(documentOf(schema, fields, types)).document;
        expect(after.types).toEqual({Curve: {base: "number", max: "number"}, Spawn: {share: "Curve"}});
        expect(after.schema).toEqual(schema);
        expect(after.fields).toEqual({a: {base: 1, max: 0}, b: [{base: 2, max: 0}], c: null, d: {share: {base: 3, max: 0}}});
    });

    test("a struct key brings a default for each of its members", () => {
        const after = addSchemaKey(SCHEMA_ROOT, "hud", {lines: "textLines", title: "string?"}, ENGINE_ENUMS)(documentOf({}, {})).document;
        expect(after.fields).toEqual({hud: {lines: [], title: null}});
    });

    test("a repeated or malformed key name is refused", () => {
        const before = documentOf({speed: "number"}, {speed: 2});
        expect(() => addSchemaKey(SCHEMA_ROOT, "speed", "number", ENGINE_ENUMS)(before)).toThrow("speed is already a key here");
        expect(() => addSchemaKey(SCHEMA_ROOT, "2fast", "number", ENGINE_ENUMS)(before)).toThrow("is not a key name");
    });
});

describe("removing and renaming a schema key", () => {
    test("removing a key drops it from the schema and from every value", () => {
        const before = documentOf({waves: [{count: "integer", tint: "rgb"}]}, {waves: [{count: 1, tint: "#ff0000"}]});
        const after = removeSchemaKey(WAVES, "tint")(before).document;
        expect(after.schema).toEqual({waves: [{count: "integer"}]});
        expect(after.fields).toEqual({waves: [{count: 1}]});
    });

    test("the last key of a nested struct stays, but the root schema may become empty", () => {
        expect(() => removeSchemaKey(WAVES, "count")(documentOf({waves: [{count: "integer"}]}, {waves: []}))).toThrow("is the last key of schema.waves");
        expect(removeSchemaKey(SCHEMA_ROOT, "speed")(documentOf({speed: "number"}, {speed: 1})).document).toEqual(documentOf({}, {}));
    });

    test("renaming keeps the key's place in the schema and in the values", () => {
        const before = documentOf({a: "number", b: "string", c: "boolean"}, {a: 1, b: "x", c: true});
        const after = renameSchemaKey(SCHEMA_ROOT, "b", "label")(before).document;
        expect(Object.keys(after.schema)).toEqual(["a", "label", "c"]);
        expect(Object.entries(after.fields)).toEqual([["a", 1], ["label", "x"], ["c", true]]);
        expect(() => renameSchemaKey(SCHEMA_ROOT, "a", "c")(before)).toThrow("c is already a key here");
        expect(() => renameSchemaKey(SCHEMA_ROOT, "missing", "d")(before)).toThrow("schema.missing is not in the schema");
    });
});

describe("retyping a schema key", () => {
    const retyped = (from: string | SceneJsonObject | string[], to: string | SceneJsonObject | string[], value: SceneJsonObject[string]) => {
        const result = retypeSchemaKey(SCHEMA_ROOT, "key", to, ENGINE_ENUMS)(documentOf({key: from}, {key: value}));
        return {value: result.document.fields.key, resetKeys: result.resetKeys, schema: result.document.schema};
    };

    test("numbers convert both ways, rounding to an integer", () => {
        expect(retyped("integer", "number", 3).value).toBe(3);
        expect(retyped("number", "integer", 2.6).value).toBe(3);
        expect(retyped("number", "integer?", 2.4).value).toBe(2);
    });

    test("adding ? keeps the value and removing it turns null into the kind default", () => {
        expect(retyped("string", "string?", "hi").value).toBe("hi");
        expect(retyped("integer?", "integer", null)).toEqual({value: 0, resetKeys: [], schema: {key: "integer"}});
        expect(retyped("integer?", "number", 4).value).toBe(4);
    });

    test("a string becomes lines and lines join back into a string", () => {
        expect(retyped("string", "textLines", "a\nb").value).toEqual(["a", "b"]);
        expect(retyped("string", "textLines", "").value).toEqual([]);
        expect(retyped("textLines", "string", ["a", "b"]).value).toBe("a\nb");
    });

    test("list elements convert one by one", () => {
        expect(retyped(["integer"], ["number"], [1, 2]).value).toEqual([1, 2]);
    });

    test("anything else resets to the new kind default and names the key", () => {
        expect(retyped("boolean", "number", true)).toEqual({value: 0, resetKeys: ["schema.key"], schema: {key: "number"}});
        expect(retyped("number", ["number"], 1)).toEqual({value: [], resetKeys: ["schema.key"], schema: {key: ["number"]}});
    });

    test("retyping an inline struct to a struct keeps its members and values", () => {
        expect(retyped({a: "number"}, {}, {a: 1})).toEqual({value: {a: 1}, resetKeys: [], schema: {key: {a: "number"}}});
    });
});

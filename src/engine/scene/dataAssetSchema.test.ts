import {describe, expect, test} from "../testing/harness";
import {DATA_ASSET_FORMAT, DATA_ASSET_VERSION, parseDataAssetDocument} from "./dataAssetDocument";
import {parseDataAssetDocumentWithSchema} from "./dataAssetSchemaDocument";
import {parseDataAssetSchema} from "./dataAssetSchema";
import type {DataAssetSchema} from "./dataAssetSchemaTypes";
import type {SceneJsonObject, SceneJsonValue} from "./sceneDocument";

const PATH = "assets/config.asset.json";
const ASSET_TYPES: ReadonlySet<string> = new Set(["prefab", "mesh"]);
const LABEL = `Data asset "${PATH}"`;

function schemaOf(schema: SceneJsonObject, fields: SceneJsonObject, types?: SceneJsonObject): DataAssetSchema | undefined {
    const document = parseDataAssetDocumentWithSchema({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: "Config", ...(types === undefined ? {} : {types}), schema, fields}, PATH);
    return parseDataAssetSchema(document, {path: PATH, assetTypes: ASSET_TYPES});
}

function fieldTypeOf(spelling: SceneJsonValue, value: SceneJsonValue, types?: SceneJsonObject): unknown {
    const field: Record<string, unknown> = {...schemaOf({field: spelling}, {field: value}, types)!.fields[0]};
    delete field.key;
    return field;
}

function failureOf(schema: SceneJsonObject, fields: SceneJsonObject, types?: SceneJsonObject): string {
    try {
        schemaOf(schema, fields, types);
    } catch (error) {
        return error instanceof Error ? error.message : String(error);
    }
    return "no error";
}

describe("data asset schema documents", () => {
    test("the types and schema blocks are kept, and a document without them reads as before", () => {
        const document = parseDataAssetDocumentWithSchema({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: "Config", types: {Range: {min: "number"}}, schema: {range: "Range"}, fields: {range: {min: 1}}});
        expect([document.types, document.schema]).toEqual([{Range: {min: "number"}}, {range: "Range"}]);
        const plain = parseDataAssetDocumentWithSchema({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: "Config", fields: {}});
        expect(Object.keys(plain)).toEqual(["format", "version", "type", "fields"]);
        expect(parseDataAssetSchema(plain, {assetTypes: ASSET_TYPES})).toBeUndefined();
    });

    test("types and schema blocks that are not objects are refused", () => {
        expect(() => parseDataAssetDocumentWithSchema({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: "Config", schema: "number"}, PATH))
            .toThrow(`${LABEL}: schema must be an object of field types, got "number"`);
        expect(() => parseDataAssetDocumentWithSchema({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: "Config", types: []}, PATH))
            .toThrow(`${LABEL}: types must be an object of named types, got []`);
    });
});

describe("data asset schema spellings", () => {
    test("every field kind reads as itself", () => {
        for (const kind of ["number", "integer", "boolean", "string", "textLines", "vec2", "vec3", "rotation", "rgb", "textColor"]) {
            expect(fieldTypeOf(kind, null)).toEqual({kind, nullable: false});
        }
    });

    test("a trailing ? makes numbers, integers, strings, assets and structs nullable", () => {
        expect(fieldTypeOf("integer?", null)).toEqual({kind: "integer", nullable: true});
        expect(fieldTypeOf("number?", null)).toEqual({kind: "number", nullable: true});
        expect(fieldTypeOf("string?", null)).toEqual({kind: "string", nullable: true});
        expect(fieldTypeOf("asset<prefab>?", null)).toEqual({kind: "asset", assetType: "prefab", nullable: true});
        expect(fieldTypeOf("Range?", null, {Range: {min: "number"}})).toEqual({kind: "struct", typeName: "Range", nullable: true, fields: [{key: "min", kind: "number", nullable: false}]});
    });

    test("asset<T> names a registered asset type", () => {
        expect(fieldTypeOf("asset<mesh>", {path: "models/cube.obj"})).toEqual({kind: "asset", assetType: "mesh", nullable: false});
    });

    test("an object is a struct and a one-element array is a list", () => {
        expect(fieldTypeOf({speed: "number", tags: ["string"]}, {speed: 1, tags: []})).toEqual({kind: "struct", nullable: false, fields: [
            {key: "speed", kind: "number", nullable: false},
            {key: "tags", kind: "list", element: {kind: "string", nullable: false}},
        ]});
        expect(fieldTypeOf([["rgb"]], [[]])).toEqual({kind: "list", element: {kind: "list", element: {kind: "rgb", nullable: false}}});
    });

    test("enums list Name=value members, or bare names that are their own value", () => {
        expect(fieldTypeOf("enum<Title=title|Playing=playing>", "Title")).toEqual({kind: "enum", members: [{name: "Title", value: "title"}, {name: "Playing", value: "playing"}]});
        expect(fieldTypeOf("enum<low|high>", "low")).toEqual({kind: "enum", members: [{name: "low", value: "low"}, {name: "high", value: "high"}]});
    });

    test("a name that is neither a field kind nor in types is looked up as an engine enum, and types win", () => {
        const engineEnumMembers = (typeName: string) => typeName === "Glyphs" ? [{name: "host", value: "host"}] : undefined;
        const document = parseDataAssetDocumentWithSchema({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: "Config", schema: {glyph: "Glyphs"}, fields: {glyph: "host"}});
        expect(parseDataAssetSchema(document, {assetTypes: ASSET_TYPES, engineEnumMembers})!.fields[0])
            .toEqual({key: "glyph", kind: "enum", members: [{name: "host", value: "host"}], typeName: "Glyphs", definedBy: "engine"});
        const shadowed = parseDataAssetDocumentWithSchema({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: "Config", types: {Glyphs: "enum<own>"}, schema: {glyph: "Glyphs"}, fields: {glyph: "own"}});
        expect(parseDataAssetSchema(shadowed, {assetTypes: ASSET_TYPES, engineEnumMembers})!.fields[0]).toEqual({key: "glyph", kind: "enum", members: [{name: "own", value: "own"}], typeName: "Glyphs"});
    });

    test("a name from types is a shared struct or enum, resolved once wherever it is used", () => {
        const types = {Curve: {base: "number", max: "number"}, Phase: "enum<Title=title|Over=over>", Wave: {curve: "Curve", phase: "Phase"}};
        const schema = schemaOf({first: "Curve", waves: ["Wave"]}, {first: {base: 1, max: 2}, waves: [{curve: {base: 0, max: 1}, phase: "Over"}]}, types)!;
        expect([...schema.types.keys()]).toEqual(["Curve", "Phase", "Wave"]);
        const curve = schema.types.get("Curve");
        expect(curve).toEqual({kind: "struct", typeName: "Curve", nullable: false, fields: [{key: "base", kind: "number", nullable: false}, {key: "max", kind: "number", nullable: false}]});
        expect(schema.types.get("Phase")).toEqual({kind: "enum", typeName: "Phase", members: [{name: "Title", value: "title"}, {name: "Over", value: "over"}]});
        expect(schema.fields[0]).toEqual({key: "first", ...curve!});
        expect(schema.fields[1]).toEqual({key: "waves", kind: "list", element: schema.types.get("Wave")!});
    });
});

describe("data asset schema errors", () => {
    test("an unregistered asset type", () => {
        expect(failureOf({ship: "asset<Ship>"}, {ship: null})).toBe(`${LABEL}: schema.ship: "Ship" is not a registered asset type`);
    });

    test("an unknown types name", () => {
        expect(failureOf({curve: "WaveCurv"}, {curve: {}}, {WaveCurve: {base: "number"}})).toBe(`${LABEL}: schema.curve: "WaveCurv" is not a field kind, names no entry in types and is no engine enum`);
        expect(failureOf({speed: "flaot"}, {speed: 1})).toBe(`${LABEL}: schema.speed: "flaot" is not a field kind, names no entry in types and is no engine enum`);
    });

    test("bad spellings", () => {
        expect(failureOf({speed: "number[]"}, {speed: []})).toBe(`${LABEL}: schema.speed: "number[]" is not a type spelling`);
        expect(failureOf({speed: "number??"}, {speed: 1})).toBe(`${LABEL}: schema.speed: "number?" is not a type spelling`);
        expect(failureOf({on: "boolean?"}, {on: true})).toBe(`${LABEL}: schema.on: "boolean?": boolean types cannot be nullable`);
        expect(failureOf({mode: "enum<a|b>?"}, {mode: "a"})).toBe(`${LABEL}: schema.mode: "enum<a|b>?": enum types cannot be nullable`);
        expect(failureOf({tags: ["string", "number"]}, {tags: []})).toBe(`${LABEL}: schema.tags: a list type is a one-element array, got 2 elements`);
        expect(failureOf({hud: {}}, {hud: {}})).toBe(`${LABEL}: schema.hud: a struct needs at least one field`);
        expect(failureOf({speed: 1}, {speed: 1})).toBe(`${LABEL}: schema.speed: a type is a string, an object or a one-element array, got 1`);
        expect(failureOf({mode: "enum<a||b>"}, {mode: "a"})).toBe(`${LABEL}: schema.mode: "" is not an enum member; write Name=value or name`);
        expect(failureOf({mode: "enum<1st=first>"}, {mode: "a"})).toBe(`${LABEL}: schema.mode: "1st=first" is not an enum member; write Name=value or name`);
        expect(failureOf({mode: "enum<a=x|b=x>"}, {mode: "a"})).toBe(`${LABEL}: schema.mode: enum member "b" repeats a name or value`);
    });

    test("bad types entries", () => {
        expect(failureOf({speed: "number"}, {speed: 1}, {number: {x: "number"}})).toBe(`${LABEL}: types.number: a types name is an identifier other than a field kind`);
        expect(failureOf({speed: "number"}, {speed: 1}, {Speed: "number"})).toBe(`${LABEL}: types.Speed: a types entry is a struct object or an enum<...>, got "number"`);
        expect(failureOf({node: "Node"}, {node: {}}, {Node: {next: "Node?"}})).toBe(`${LABEL}: types.Node.next: "Node" refers to itself`);
        expect(failureOf({speed: "number"}, {speed: 1}, {Unused: "enum<>"})).toBe(`${LABEL}: types.Unused: "" is not an enum member; write Name=value or name`);
    });

    test("a types block without a schema block", () => {
        const document = parseDataAssetDocumentWithSchema({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: "Config", types: {Range: {min: "number"}}, fields: {}}, PATH);
        expect(() => parseDataAssetSchema(document, {path: PATH, assetTypes: ASSET_TYPES})).toThrow(`${LABEL}: types: is read only alongside a schema block`);
    });

    test("fields and schema keys must match both ways, nested ones by path", () => {
        expect(failureOf({speed: "number"}, {speed: 1, retired: 2})).toBe(`${LABEL}: fields.retired: is not in the schema`);
        expect(failureOf({speed: "number", limit: "number"}, {speed: 1})).toBe(`${LABEL}: schema.limit: has no value in fields`);
        expect(failureOf({hud: {fps: "string"}}, {hud: {fps: "", old: 1}})).toBe(`${LABEL}: fields.hud.old: is not in the schema`);
        expect(failureOf({waves: [{count: "integer"}]}, {waves: [{count: 1}, {}]})).toBe(`${LABEL}: schema.waves[1].count: has no value in fields`);
    });

    test("struct and list values must have their shape", () => {
        expect(failureOf({hud: {fps: "string"}}, {hud: 3})).toBe(`${LABEL}: fields.hud: must be an object, as its schema is a struct`);
        expect(failureOf({hud: {fps: "string"}}, {hud: null})).toBe(`${LABEL}: fields.hud: must be an object, as its schema is a struct`);
        expect(failureOf({tags: ["string"]}, {tags: "a"})).toBe(`${LABEL}: fields.tags: must be a list, as its schema is a list`);
        const range = schemaOf({range: "Range?"}, {range: null}, {Range: {min: "number"}})!.fields[0];
        expect(range.kind === "struct" && range.nullable).toBe(true);
    });
});

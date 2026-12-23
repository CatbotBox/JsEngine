import {describe, expect, test} from "../testing/harness";
import {DATA_ASSET_FORMAT, DATA_ASSET_VERSION} from "./dataAssetDocument";
import {parseDataAssetSchema} from "./dataAssetSchema";
import {parseDataAssetDocumentWithSchema} from "./dataAssetSchemaDocument";
import type {DataAssetSchema} from "./dataAssetSchemaTypes";
import type {SceneJsonObject, SceneJsonValue} from "./sceneDocument";

const PATH = "assets/config.asset.json";
const LABEL = `Data asset "${PATH}"`;
const RANGE_TYPES = {Range: {min: "number"}};
const NOT_A_TYPE = "is not a field kind, names no entry in types and is no engine enum";

type Blocks = {readonly [block in "types" | "schema" | "fields"]?: SceneJsonValue};

function read(blocks: Blocks): DataAssetSchema | undefined {
    const document = parseDataAssetDocumentWithSchema({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: "Config", fields: {}, ...blocks}, PATH);
    return parseDataAssetSchema(document, {
        path: PATH,
        assetTypes: new Set(["prefab", "mesh"]),
        engineEnumMembers: typeName => typeName === "Glyphs" ? [{name: "host", value: "host"}] : undefined,
    });
}

function readField(spelling: SceneJsonValue, value: SceneJsonValue, types?: SceneJsonObject): unknown {
    const {key, ...field} = read({schema: {value: spelling}, fields: {value}, ...(types === undefined ? {} : {types})})!.fields[0];
    return field;
}

describe("data asset schemas", () => {
    test("a document without types or schema blocks has no schema", () => {
        expect(read({fields: {speed: 1}})).toBeUndefined();
    });

    test("every plain field kind reads as itself", () => {
        for (const kind of ["number", "integer", "boolean", "string", "textLines", "vec2", "vec3", "rotation", "rgb", "textColor"]) expect(readField(kind, null)).toEqual({kind, nullable: false});
    });

    const spellings: readonly {readonly spelling: SceneJsonValue, readonly value: SceneJsonValue, readonly types?: SceneJsonObject, readonly field: object}[] = [
        {spelling: "integer?", value: null, field: {kind: "integer", nullable: true}},
        {spelling: "number?", value: null, field: {kind: "number", nullable: true}},
        {spelling: "string?", value: null, field: {kind: "string", nullable: true}},
        {spelling: "asset<prefab>?", value: null, field: {kind: "asset", assetType: "prefab", nullable: true}},
        {spelling: "asset<mesh>", value: {path: "models/cube.obj"}, field: {kind: "asset", assetType: "mesh", nullable: false}},
        {spelling: "Range?", value: null, types: RANGE_TYPES, field: {kind: "struct", typeName: "Range", nullable: true, fields: [{key: "min", kind: "number", nullable: false}]}},
        {spelling: {speed: "number"}, value: {speed: 1}, field: {kind: "struct", nullable: false, fields: [{key: "speed", kind: "number", nullable: false}]}},
        {spelling: [["rgb"]], value: [[]], field: {kind: "list", element: {kind: "list", element: {kind: "rgb", nullable: false}}}},
        {spelling: "enum<Title=title|Over=over>", value: "Title", field: {kind: "enum", members: [{name: "Title", value: "title"}, {name: "Over", value: "over"}]}},
        {spelling: "enum<low|high>", value: "low", field: {kind: "enum", members: [{name: "low", value: "low"}, {name: "high", value: "high"}]}},
        {spelling: "Glyphs", value: "host", field: {kind: "enum", members: [{name: "host", value: "host"}], typeName: "Glyphs", definedBy: "engine"}},
        {spelling: "Glyphs", value: "own", types: {Glyphs: "enum<own>"}, field: {kind: "enum", members: [{name: "own", value: "own"}], typeName: "Glyphs"}},
    ];
    for (const {spelling, value, types, field} of spellings) {
        test(`${JSON.stringify(spelling)}${types === undefined ? "" : ` with types ${JSON.stringify(types)}`} reads as its field type`, () => expect(readField(spelling, value, types)).toEqual(field));
    }

    test("a name from types is a shared struct or enum, resolved once wherever it is used", () => {
        const types = {Curve: {base: "number"}, Phase: "enum<Over=over>", Wave: {curve: "Curve", phase: "Phase"}};
        const schema = read({types, schema: {first: "Curve", waves: ["Wave"]}, fields: {first: {base: 1}, waves: [{curve: {base: 0}, phase: "Over"}]}})!;
        expect([...schema.types.keys()]).toEqual(["Curve", "Phase", "Wave"]);
        expect(schema.types.get("Phase")).toEqual({kind: "enum", typeName: "Phase", members: [{name: "Over", value: "over"}]});
        expect(schema.fields).toEqual([{key: "first", ...schema.types.get("Curve")!}, {key: "waves", kind: "list", element: schema.types.get("Wave")!}]);
    });

    const refused: readonly (readonly [blocks: Blocks, message: string])[] = [
        [{schema: "number"}, `schema must be an object of field types, got "number"`],
        [{types: []}, "types must be an object of named types, got []"],
        [{types: RANGE_TYPES}, "types: is read only alongside a schema block"],
        [{schema: {ship: "asset<Ship>"}}, `schema.ship: "Ship" is not a registered asset type`],
        [{schema: {speed: "flaot"}}, `schema.speed: "flaot" ${NOT_A_TYPE}`],
        [{schema: {speed: "number[]"}}, `schema.speed: "number[]" is not a type spelling`],
        [{schema: {speed: "number??"}}, `schema.speed: "number?" is not a type spelling`],
        [{schema: {on: "boolean?"}}, `schema.on: "boolean?": boolean types cannot be nullable`],
        [{schema: {mode: "enum<a|b>?"}}, `schema.mode: "enum<a|b>?": enum types cannot be nullable`],
        [{schema: {tags: ["string", "number"]}}, "schema.tags: a list type is a one-element array, got 2 elements"],
        [{schema: {hud: {}}}, "schema.hud: a struct needs at least one field"],
        [{schema: {speed: 1}}, "schema.speed: a type is a string, an object or a one-element array, got 1"],
        [{schema: {mode: "enum<a||b>"}}, `schema.mode: "" is not an enum member; write Name=value or name`],
        [{schema: {mode: "enum<1st=first>"}}, `schema.mode: "1st=first" is not an enum member; write Name=value or name`],
        [{schema: {mode: "enum<a=x|b=x>"}}, `schema.mode: enum member "b" repeats a name or value`],
        [{schema: {}, types: {number: {x: "number"}}}, "types.number: a types name is an identifier other than a field kind"],
        [{schema: {}, types: {Speed: "number"}}, `types.Speed: a types entry is a struct object or an enum<...>, got "number"`],
        [{schema: {}, types: {Node: {next: "Node?"}}}, `types.Node.next: "Node" refers to itself`],
        [{schema: {}, types: {Unused: "enum<>"}}, `types.Unused: "" is not an enum member; write Name=value or name`],
        [{schema: {speed: "number"}, fields: {speed: 1, retired: 2}}, "fields.retired: is not in the schema"],
        [{schema: {speed: "number", limit: "number"}, fields: {speed: 1}}, "schema.limit: has no value in fields"],
        [{schema: {hud: {fps: "string"}}, fields: {hud: {fps: "", old: 1}}}, "fields.hud.old: is not in the schema"],
        [{schema: {waves: [{count: "integer"}]}, fields: {waves: [{count: 1}, {}]}}, "schema.waves[1].count: has no value in fields"],
        [{schema: {hud: {fps: "string"}}, fields: {hud: 3}}, "fields.hud: must be an object, as its schema is a struct"],
        [{schema: {hud: {fps: "string"}}, fields: {hud: null}}, "fields.hud: must be an object, as its schema is a struct"],
        [{schema: {tags: ["string"]}, fields: {tags: "a"}}, "fields.tags: must be a list, as its schema is a list"],
    ];
    for (const [blocks, message] of refused) {
        test(`refuses ${JSON.stringify(blocks)}`, () => expect(() => read(blocks)).toThrow(`${LABEL}: ${message}`));
    }
});

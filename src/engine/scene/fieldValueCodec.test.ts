import {describe, expect, test} from "../testing/harness";
import {engineRegistry} from "../testing/engineRegistry";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {sceneText} from "../testing/sceneDocuments";
import {makeEntityHandle, NULL_ENTITY} from "../core/entity";
import type {Entity} from "../core/entity";
import {Vec2, Vec3, Vec4} from "../math/types/vec";
import {Color} from "../rendering/color";
import {ShaderSource} from "../rendering/shaderSource";
import {TextColor} from "../rendering/textColor";
import {FaceCulling} from "../rendering/3d/faceCulling";
import {Mesh} from "../rendering/3d/mesh";
import {SpriteImage} from "../rendering/2d/spriteImage";
import {SpritePatternColor, spritePatternImage} from "../rendering/2d/spritePattern";
import {decodeBase64, encodeBase64} from "./base64";
import {structFields} from "./componentSchemaBuilder";
import {defaultFieldValue} from "./fieldDefaults";
import type {FieldType, FieldTypeDefinition} from "./fieldSchema";
import {decodeFieldValue, encodeFieldValue} from "./fieldValueCodec";
import type {FieldDecodeContext} from "./fieldValueCodec";
import {PrefabAsset} from "./prefabAsset";
import {platformSceneAssetLoader} from "./sceneAssets";
import type {SceneJsonObject, SceneJsonValue} from "./sceneDocument";

const PATH = "entities[2].components.Thing.value";
const KNOWN_ENTITY = makeEntityHandle(5, 1);
const UNKNOWN_ENTITY = makeEntityHandle(6, 1);
const KNOWN_SCENE_ID = 3;
const UNKNOWN_SCENE_ID = 99;
const PATTERN_RGB = Color.hex("#40e0ff");
const LONGEST_BASE64_TEST_LENGTH = 10;
const BYTE_VALUES = 256;
const ASSETS = platformSceneAssetLoader(new MemoryPlatform({files: {
    "tri.obj": "v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n",
    "enemy.prefab.json": sceneText(),
    "glow.wgsl": "fn surface() {}",
}}));

class Range {
    public constructor(public min = 0, public max = 1) {
    }
}

class Curve {
    public constructor(public readonly keys: number[] = []) {
    }
}

const CURVE_TYPE: FieldTypeDefinition<Curve> = {
    name: "Curve",
    encode: curve => curve.keys.join(" "),
    decode: (json, path) => {
        if (typeof json !== "string") throw new Error(`${path}: a curve is a string of keys`);
        return new Curve(json.split(" ").map(Number));
    },
    defaultValue: () => new Curve(),
};
const REGISTRY = engineRegistry();
REGISTRY.registerFieldType(CURVE_TYPE);

const NUMBER: FieldType = {kind: "number"};
const NULLABLE_NUMBER: FieldType = {kind: "number", nullable: true};
const INTEGER: FieldType = {kind: "integer"};
const NULLABLE_INTEGER: FieldType = {kind: "integer", nullable: true};
const BOOLEAN: FieldType = {kind: "boolean"};
const STRING: FieldType = {kind: "string", nullable: false};
const NULLABLE_STRING: FieldType = {kind: "string", nullable: true};
const TEXT_LINES: FieldType = {kind: "textLines"};
const VEC2: FieldType = {kind: "vec2"};
const VEC3: FieldType = {kind: "vec3"};
const ROTATION: FieldType = {kind: "rotation"};
const RGB: FieldType = {kind: "rgb"};
const TEXT_COLOR: FieldType = {kind: "textColor"};
const CULLING: FieldType = {kind: "enum", members: [{name: "BackFaces", value: FaceCulling.BackFaces}, {name: "None", value: FaceCulling.None}]};
const ENTITY: FieldType = {kind: "entity", nullable: true};
const RANGE_FIELDS = structFields<Range>().number("min").number("max").build();
const RANGE: FieldType = {kind: "struct", typeName: "Range", fields: RANGE_FIELDS, create: () => new Range()};
const PLAIN_RANGE: FieldType = {kind: "struct", fields: RANGE_FIELDS};
const NULLABLE_RANGE: FieldType = {...RANGE, nullable: true};
const NUMBERS: FieldType = {kind: "list", element: NUMBER};
const RANGES: FieldType = {kind: "list", element: RANGE};
const CURVE: FieldType = {kind: "custom", typeName: "Curve"};
const UNREGISTERED: FieldType = {kind: "custom", typeName: "Spline"};
const MESH: FieldType = {kind: "asset", assetType: "mesh"};
const PREFAB: FieldType = {kind: "asset", assetType: "prefab"};
const SHADER: FieldType = {kind: "asset", assetType: "shader"};
const SPRITE_IMAGE: FieldType = {kind: "asset", assetType: "spriteImage"};

function sceneIdOf(entity: Entity): number | undefined {
    return entity === KNOWN_ENTITY ? KNOWN_SCENE_ID : undefined;
}

function encode(type: FieldType, value: unknown, dangling: string[] = [], unsaved: string[] = []): SceneJsonValue {
    return encodeFieldValue(type, value, {sceneIdOf, reportDanglingEntity: path => dangling.push(path), reportUnsavedAsset: path => unsaved.push(path), fieldTypes: REGISTRY}, PATH);
}

function decodeContext(dangling: string[] = []): FieldDecodeContext {
    return {
        entityOf: sceneId => sceneId === KNOWN_SCENE_ID ? KNOWN_ENTITY : undefined,
        reportDanglingEntity: path => dangling.push(path),
        assets: ASSETS,
        inlineSpriteImages: new Map(),
        fieldTypes: REGISTRY,
    };
}

function decode(type: FieldType, json: SceneJsonValue, context: FieldDecodeContext = decodeContext()): unknown {
    return decodeFieldValue(type, json, context, PATH);
}

describe("field value codec", () => {
    const saved: readonly (readonly [what: string, type: FieldType, value: unknown, json: SceneJsonValue])[] = [
        ["a number", NUMBER, 1.5, 1.5],
        ["NaN", NUMBER, Number.NaN, "NaN"],
        ["Infinity", NUMBER, Number.POSITIVE_INFINITY, "Infinity"],
        ["-Infinity", NUMBER, Number.NEGATIVE_INFINITY, "-Infinity"],
        ["a set nullable number", NULLABLE_NUMBER, 2.5, 2.5],
        ["an unset nullable number", NULLABLE_NUMBER, undefined, null],
        ["a nullable NaN", NULLABLE_NUMBER, Number.NaN, "NaN"],
        ["an integer", INTEGER, 7, 7],
        ["a set nullable integer", NULLABLE_INTEGER, 3, 3],
        ["an unset nullable integer", NULLABLE_INTEGER, undefined, null],
        ["a boolean", BOOLEAN, false, false],
        ["a string", STRING, "#", "#"],
        ["an unset nullable string", NULLABLE_STRING, undefined, null],
        ["text lines", TEXT_LINES, ["ab", "cd"], ["ab", "cd"]],
        ["a vec2", VEC2, Vec2.alloc(1.5, Number.POSITIVE_INFINITY), [1.5, "Infinity"]],
        ["a vec3 with infinite values", VEC3, Vec3.alloc(1, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY), [1, "Infinity", "-Infinity"]],
        ["a vec3 as the shortest decimals of its float32 values", VEC3, Vec3.alloc(-1.1, 0.4, 3.3), [-1.1, 0.4, 3.3]],
        ["a rotation", ROTATION, Vec4.alloc(0, 0, 0.6, 0.8), [0, 0, 0.6, 0.8]],
        ["a rotation that is not normalized", ROTATION, Vec4.alloc(0, 0, 2, 0), [0, 0, 2, 0]],
        ["an rgb", RGB, Color.hex("#12abef"), "#12abef"],
        ["a small rgb", RGB, Color.hex("#000001"), "#000001"],
        ["the default text color", TEXT_COLOR, TextColor.DEFAULT, "default"],
        ["a palette text color", TEXT_COLOR, TextColor.BRIGHT_RED, {palette: 9}],
        ["an rgb text color", TEXT_COLOR, TextColor.rgb(1, 2, 3), "#010203"],
        ["an enum by its member name", CULLING, FaceCulling.None, "None"],
        ["an entity by its scene id", ENTITY, KNOWN_ENTITY, KNOWN_SCENE_ID],
        ["no entity", ENTITY, NULL_ENTITY, null],
        ["entities in a list", {kind: "list", element: ENTITY}, [KNOWN_ENTITY, NULL_ENTITY], [KNOWN_SCENE_ID, null]],
        ["an empty list", NUMBERS, [], []],
        ["structs in a list", RANGES, [new Range(0, 4), new Range()], [{min: 0, max: 4}, {min: 0, max: 1}]],
        ["a set nullable struct", NULLABLE_RANGE, new Range(0, 5), {min: 0, max: 5}],
        ["an unset nullable struct", NULLABLE_RANGE, undefined, null],
        ["a custom value through its registered codec", CURVE, new Curve([0, 0.5, 1]), "0 0.5 1"],
        ["no asset", MESH, undefined, null],
    ];
    for (const [what, type, value, json] of saved) {
        test(`${what} saves as ${JSON.stringify(json)} and loads back`, () => {
            expect(encode(type, value)).toEqual(json);
            expect(decode(type, json)).toEqual(value);
        });
    }

    test("negative zero saves as 0, also inside a list", () => {
        expect([Object.is(encode(NUMBER, -0), 0), Object.is((encode(NUMBERS, [-0]) as number[])[0], 0)]).toEqual([true, true]);
    });

    test("text lines are copied both ways", () => {
        const lines = ["ab"];
        expect([encode(TEXT_LINES, lines) === lines, decode(TEXT_LINES, lines) === lines]).toEqual([false, false]);
    });

    test("a struct loads into its created value, a plain one into an object with neutral values, and missing keys keep the default", () => {
        const range = decode(RANGE, {min: 9}) as Range;
        expect(range).toBeInstanceOf(Range);
        expect([range.min, range.max]).toEqual([9, 1]);
        expect((decode(RANGES, [{}]) as Range[])[0]).toBeInstanceOf(Range);
        const plain = decode(PLAIN_RANGE, {min: 2}) as object;
        expect(Object.getPrototypeOf(plain)).toBe(Object.prototype);
        expect(plain).toEqual({min: 2, max: 0});
    });

    test("struct keys the schema lacks are reported instead of refused when the context reports schema changes", () => {
        const changes: unknown[] = [];
        const context: FieldDecodeContext = {...decodeContext(), reportSchemaChange: (...change) => changes.push(change)};
        expect((decode(RANGE, {min: 3, old: 1}, context) as Range).min).toBe(3);
        expect(changes).toEqual([["Range", ["max"], ["old"]]]);
    });

    const refusedJson: readonly (readonly [type: FieldType, json: SceneJsonValue, message: string])[] = [
        [NUMBER, "fast", `: expected a number, "NaN", "Infinity" or "-Infinity", got "fast"`],
        [NUMBER, null, ": expected a number"],
        [INTEGER, "Infinity", ": expected a whole number"],
        [NULLABLE_INTEGER, 1.5, ": expected a whole number, got 1.5"],
        [BOOLEAN, "yes", `: expected true or false, got "yes"`],
        [STRING, null, ": expected a string, got null"],
        [TEXT_LINES, ["x", 1], ": expected an array of strings"],
        [VEC2, [1], ": expected an array of 2 numbers, got [1]"],
        [VEC3, [1, 2], ": expected an array of 3 numbers, got [1,2]"],
        [VEC3, [1, "x", 3], "[1]: expected a number"],
        [ROTATION, [0, 0, 1], ": expected an array of 4 numbers"],
        [RGB, "red", `: expected a "#rrggbb" colour, got "red"`],
        [RGB, "#12abeg", `: expected a "#rrggbb" colour`],
        [TEXT_COLOR, {palette: 300}, ".palette: expected a whole number in [0, 255], got 300"],
        [TEXT_COLOR, "blue", `: expected "default", {"palette": n} or "#rrggbb"`],
        [CULLING, "Sideways", `: expected one of "BackFaces", "None", got "Sideways"`],
        [ENTITY, 0, ": expected an entity id (a whole number >= 1) or null, got 0"],
        [ENTITY, "3", ": expected an entity id"],
        [NUMBERS, {length: 1}, ": expected an array"],
        [NUMBERS, [1, "x"], "[1]: expected a number"],
        [RANGES, [{min: 0, max: "x"}], "[0].max: expected a number"],
        [RANGE, null, ": expected an object of Range's fields, got null"],
        [NULLABLE_RANGE, 2, ": expected an object of Range's fields or null, got 2"],
        [RANGE, {min: 1, mn: 2, mx: 3}, `: Range has no fields "mn", "mx"`],
        [PLAIN_RANGE, {extra: 1}, `: the struct has no field "extra"`],
        [CURVE, 3, ": a curve is a string of keys"],
        [UNREGISTERED, "0", `: the custom field type "Spline" is not registered`],
        [{kind: "asset", assetType: "Sound"}, {path: "a.wav"}, `: the asset type "Sound" is not registered`],
        [MESH, {path: ""}, ".path: expected a non-empty file path"],
        [SPRITE_IMAGE, {path: "a.png"}, `: could not load "a.png": `],
        [SPRITE_IMAGE, {pixels: []}, `: expected {"path": "<file>"}`],
        [SPRITE_IMAGE, {width: 2, height: 2, rgbaBase64: "AAAAAA=="}, ".rgbaBase64: expected 16 bytes for 2x2, got 4"],
        [SPRITE_IMAGE, {width: 1, height: 1, rgbaBase64: "AA!A"}, `.rgbaBase64: base64 text has an invalid character "!"`],
        [SPRITE_IMAGE, {width: -1, height: 1, rgbaBase64: ""}, ".width: expected a whole number >= 0"],
        [SPRITE_IMAGE, {width: 1, height: 1, rgbaBase64: "AAAAAA==", pixelsPerUnit: -1}, ".pixelsPerUnit: expected a finite number above 0, got -1"],
        [SPRITE_IMAGE, {rows: ["#", 3], palette: []}, `.rows: expected an array of strings, got ["#",3]`],
        [SPRITE_IMAGE, {rows: ["#"]}, ".palette: expected an array, got nothing"],
        [SPRITE_IMAGE, {rows: [], palette: ["#"]}, `.palette[0]: expected an object with "char" and "rgb", got "#"`],
        [SPRITE_IMAGE, {rows: [], palette: [{char: 1, rgb: "#000000"}]}, ".palette[0].char: expected a string, got 1"],
        [SPRITE_IMAGE, {rows: [], palette: [{char: "#", rgb: "#00000"}]}, `.palette[0].rgb: expected a "#rrggbb" colour, got "#00000"`],
        [SPRITE_IMAGE, {rows: ["#"], palette: [], pixelsPerUnit: -1}, ".pixelsPerUnit: expected a finite number above 0, got -1"],
    ];
    test("loading refuses values that do not fit, naming the field path", () => {
        for (const [type, json, message] of refusedJson) expect(() => decode(type, json)).toThrow(`${PATH}${message}`);
        expect(() => decode(MESH, {path: "tri.obj"}, {...decodeContext(), assets: undefined})).toThrow(`Scene field ${PATH}: loading "tri.obj" needs an asset loader`);
    });

    const refusedValues: readonly (readonly [type: FieldType, value: unknown, message: string])[] = [
        [NUMBER, undefined, ": expected a number, got nothing"],
        [NULLABLE_NUMBER, "2", `: expected a number or undefined, got "2"`],
        [INTEGER, 7.5, ": expected a whole number, got 7.5"],
        [NULLABLE_INTEGER, 1.5, ": expected a whole number or undefined, got 1.5"],
        [STRING, undefined, ": expected a string"],
        [VEC2, Vec3.alloc(), ": expected 2 numbers"],
        [VEC3, Vec4.alloc(), ": expected 3 numbers"],
        [RGB, 0x1000000, ": expected a Color, got 16777216"],
        [TEXT_COLOR, -1, ": expected a TextColor"],
        [CULLING, 7, ": expected one of 0, 2, got 7"],
        [NUMBERS, new Float32Array(2), ": expected an array"],
        [RANGE, null, ": expected an object holding Range's fields, got null"],
        [RANGE, {min: 1}, ".max: expected a number, got nothing"],
        [NULLABLE_RANGE, 2, ": expected an object holding Range's fields or undefined, got 2"],
        [UNREGISTERED, new Curve(), `: the custom field type "Spline" is not registered`],
        [MESH, "tri.obj", ": expected a Mesh or undefined"],
        [PREFAB, {path: "enemy.prefab.json"}, ": expected a PrefabAsset or undefined"],
        [SHADER, "fn surface() {}", ": expected a ShaderSource or undefined"],
    ];
    test("saving refuses values that do not fit, naming the field path", () => {
        for (const [type, value, message] of refusedValues) expect(() => encode(type, value)).toThrow(`${PATH}${message}`);
    });

    test("a reference to an entity that is not part of the scene saves and loads as none, and is reported", () => {
        const danglingSaved: string[] = [], danglingLoaded: string[] = [];
        expect([encode(ENTITY, UNKNOWN_ENTITY, danglingSaved), danglingSaved]).toEqual([null, [PATH]]);
        expect([decode(ENTITY, UNKNOWN_SCENE_ID, decodeContext(danglingLoaded)), danglingLoaded]).toEqual([NULL_ENTITY, [PATH]]);
    });

    test("meshes, prefabs and shaders load from their file through the loader's cache and save as its path", () => {
        const mesh = decode(MESH, {path: "tri.obj"}) as Mesh, prefab = decode(PREFAB, {path: "enemy.prefab.json"}), shader = decode(SHADER, {path: "glow.wgsl"}) as ShaderSource;
        expect([mesh instanceof Mesh, mesh.triangleCount, prefab instanceof PrefabAsset, shader instanceof ShaderSource, shader.code]).toEqual([true, 1, true, true, "fn surface() {}"]);
        expect([decode(MESH, {path: "tri.obj"}) === mesh, decode(PREFAB, {path: "enemy.prefab.json"}) === prefab]).toEqual([true, true]);
        expect([encode(MESH, mesh), encode(PREFAB, prefab), encode(SHADER, shader)]).toEqual([{path: "tri.obj"}, {path: "enemy.prefab.json"}, {path: "glow.wgsl"}]);
    });

    test("a mesh that came from no file saves as null and is reported unsaved", () => {
        const unsaved: string[] = [];
        expect([encode(MESH, Mesh.parseObj("v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n"), [], unsaved), unsaved]).toEqual([null, [PATH]]);
    });

    test("base64 round-trips every length and byte value", () => {
        const everyByte = new Uint8Array(BYTE_VALUES).map((_, i) => i);
        for (let length = 0; length <= LONGEST_BASE64_TEST_LENGTH; length++) expect(decodeBase64(encodeBase64(everyByte.subarray(1, 1 + length)))).toEqual(everyByte.slice(1, 1 + length));
        expect(decodeBase64(encodeBase64(everyByte))).toEqual(everyByte);
        expect(encodeBase64(new Uint8Array([0xFB, 0xFF]))).toBe("+/8=");
        expect(() => decodeBase64("abc")).toThrow("multiple of 4");
    });
});

describe("sprite images in fields", () => {
    test("pixels save inline as base64 RGBA, and equal ones share one image within a load", () => {
        const image = SpriteImage.fromPixels(2, 1, new Uint8Array([1, 2, 3, 255, 4, 5, 6, 128]));
        const encoded = encode(SPRITE_IMAGE, image), context = decodeContext();
        expect(encoded).toEqual({width: 2, height: 1, rgbaBase64: encodeBase64(image.rgba)});
        const decoded = decode(SPRITE_IMAGE, encoded, context) as SpriteImage;
        expect([decoded.sizeX, decoded.sizeY, [...decoded.rgba], decoded.sourcePath]).toEqual([2, 1, [...image.rgba], undefined]);
        expect(decode(SPRITE_IMAGE, encoded, context)).toBe(decoded);
    });

    test("a pattern saves inline as its rows and palette and decodes back to the same pixels, while one from a file saves as its path", () => {
        const colors = [new SpritePatternColor("#", PATTERN_RGB), new SpritePatternColor("o", Color.hex("#102030"))];
        const image = spritePatternImage(["#.", ".o"], colors);
        const encoded = encode(SPRITE_IMAGE, image);
        expect(encoded).toEqual({rows: ["#.", ".o"], palette: [{char: "#", rgb: "#40e0ff"}, {char: "o", rgb: "#102030"}]});
        const decoded = decode(SPRITE_IMAGE, encoded) as SpriteImage;
        expect([decoded.sizeX, decoded.sizeY, [...decoded.rgba], decoded.sourcePath]).toEqual([2, 2, [...image.rgba], undefined]);
        expect(encode(SPRITE_IMAGE, decoded)).toEqual(encoded);
        expect(encode(SPRITE_IMAGE, SpriteImage.fromPatternSource({rows: ["#"], palette: colors}, "ship.pattern.json"))).toEqual({path: "ship.pattern.json"});
    });

    test("an inline image keeps its pixels per unit, which also sets it apart from an equal image", () => {
        const pixels = SpriteImage.fromPixels(2, 1, new Uint8Array(8), 2);
        const pattern = SpriteImage.fromPatternSource({rows: ["##"], palette: [new SpritePatternColor("#", PATTERN_RGB)], pixelsPerUnit: 2});
        for (const image of [pixels, pattern]) {
            const encoded = encode(SPRITE_IMAGE, image) as SceneJsonObject, context = decodeContext();
            const decoded = decode(SPRITE_IMAGE, encoded, context) as SpriteImage;
            expect([encoded.pixelsPerUnit, decoded.pixelsPerUnit]).toEqual([2, 2]);
            expect(decode(SPRITE_IMAGE, {...encoded, pixelsPerUnit: 1}, context)).not.toBe(decoded);
        }
    });

    test("equal inline patterns share one image within a load, whatever their key order, and not across loads", () => {
        const palette = [{char: "#", rgb: "#40e0ff"}], context = decodeContext();
        const first = decode(SPRITE_IMAGE, {rows: ["#"], palette}, context);
        expect(decode(SPRITE_IMAGE, {palette: [{rgb: "#40e0ff", char: "#"}], rows: ["#"]}, context)).toBe(first);
        expect(decode(SPRITE_IMAGE, {rows: ["##"], palette}, context)).not.toBe(first);
        expect(decode(SPRITE_IMAGE, {rows: ["#"], palette})).not.toBe(first);
    });
});

test("every field kind has a fresh, neutral default that its codec accepts", () => {
    const defaults: readonly (readonly [type: FieldType, value: unknown])[] = [
        [NUMBER, 0], [NULLABLE_NUMBER, undefined], [INTEGER, 0], [NULLABLE_INTEGER, undefined], [BOOLEAN, false], [STRING, ""], [NULLABLE_STRING, undefined],
        [TEXT_LINES, []], [VEC2, Vec2.alloc()], [VEC3, Vec3.alloc()], [ROTATION, Vec4.alloc(0, 0, 0, 1)], [RGB, Color.hex("#ffffff")], [TEXT_COLOR, TextColor.DEFAULT],
        [CULLING, FaceCulling.BackFaces], [ENTITY, NULL_ENTITY], [PREFAB, undefined], [NUMBERS, []], [RANGE, new Range()], [PLAIN_RANGE, {min: 0, max: 0}], [NULLABLE_RANGE, undefined], [CURVE, new Curve()],
    ];
    for (const [type, value] of defaults) {
        const made = defaultFieldValue(type, REGISTRY);
        expect(made).toEqual(value);
        expect(() => encode(type, made)).not.toThrow();
        if (typeof made === "object") expect(defaultFieldValue(type, REGISTRY)).not.toBe(made);
    }
    expect(() => defaultFieldValue(UNREGISTERED)).toThrow(`the custom field type "Spline" is not registered`);
});

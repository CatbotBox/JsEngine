import {describe, expect, test} from "../testing/harness";
import {makeEntityHandle, NULL_ENTITY} from "../core/entity";
import {Vec, Vec3, Vec4} from "../math/types/vec";
import {TextColor} from "../rendering/textColor";
import {FaceCulling} from "../rendering/3d/faceCulling";
import {Mesh} from "../rendering/3d/mesh";
import type {MeshLoadOptions} from "../rendering/3d/mesh";
import {SpriteImage} from "../rendering/2d/spriteImage";
import {SpritePatternColor, spritePatternImage} from "../rendering/2d/spritePattern";
import {decodeFieldValue, encodeFieldValue} from "./fieldValueCodec";
import type {FieldDecodeContext, FieldEncodeContext} from "./fieldValueCodec";
import type {FieldSchema} from "./fieldSchema";
import type {SceneAssetLoader} from "./sceneAssets";
import type {SceneJsonObject, SceneJsonValue} from "./sceneDocument";
import {decodeBase64, encodeBase64} from "./base64";
import {ComponentSchemaRegistry} from "./componentSchemaRegistry";
import {registerEngineComponentSchemas} from "./engineComponentSchemas";

const PATH = "entities[2].components.Thing.value";
const TRIANGLE_OBJ = "v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n";
const KNOWN_ENTITY = makeEntityHandle(5, 1);
const UNKNOWN_ENTITY = makeEntityHandle(6, 1);
const KNOWN_SCENE_ID = 3;
const PATTERN_RGB = 0x40E0FF;
const OTHER_PATTERN_RGB = 0x102030;
const PATTERN_FILE_PATH = "sprites/ship.pattern.json";
const UNKNOWN_SCENE_ID = 99;
const LONGEST_BASE64_TEST_LENGTH = 10;
const BYTE_VALUES = 256;
const ENGINE_REGISTRY = engineRegistry();

function engineRegistry(): ComponentSchemaRegistry {
    const registry = new ComponentSchemaRegistry();
    registerEngineComponentSchemas(registry);
    return registry;
}

const field = {
    number: {key: "value", kind: "number"},
    integer: {key: "value", kind: "integer"},
    boolean: {key: "value", kind: "boolean"},
    string: {key: "value", kind: "string", nullable: false},
    nullableString: {key: "value", kind: "string", nullable: true},
    textLines: {key: "value", kind: "textLines"},
    vec3: {key: "value", kind: "vec3"},
    rotation: {key: "value", kind: "rotation"},
    rgb: {key: "value", kind: "rgb"},
    textColor: {key: "value", kind: "textColor"},
    faceCulling: {key: "value", kind: "enum", members: [
        {name: "BackFaces", value: FaceCulling.BackFaces},
        {name: "FrontFaces", value: FaceCulling.FrontFaces},
        {name: "None", value: FaceCulling.None},
    ]},
    entity: {key: "value", kind: "entity", nullable: true},
    mesh: {key: "value", kind: "asset", assetType: "mesh"},
    spriteImage: {key: "value", kind: "asset", assetType: "spriteImage"},
} satisfies Record<string, FieldSchema>;

interface EncodeRecorder {
    readonly context: FieldEncodeContext;
    readonly dangling: string[];
    readonly unsaved: string[];
}

function encodeRecorder(): EncodeRecorder {
    const dangling: string[] = [];
    const unsaved: string[] = [];
    const context: FieldEncodeContext = {
        sceneIdOf: entity => entity === KNOWN_ENTITY ? KNOWN_SCENE_ID : undefined,
        reportDanglingEntity: path => dangling.push(path),
        reportUnsavedAsset: path => unsaved.push(path),
        fieldTypes: ENGINE_REGISTRY,
    };
    return {context, dangling, unsaved};
}

interface DecodeRecorder {
    readonly context: FieldDecodeContext;
    readonly dangling: string[];
}

function decodeRecorder(assets?: SceneAssetLoader): DecodeRecorder {
    const dangling: string[] = [];
    const context: FieldDecodeContext = {
        entityOf: sceneId => sceneId === KNOWN_SCENE_ID ? KNOWN_ENTITY : undefined,
        reportDanglingEntity: path => dangling.push(path),
        assets,
        inlineSpriteImages: new Map(),
        fieldTypes: ENGINE_REGISTRY,
    };
    return {context, dangling};
}

function encode(schema: FieldSchema, value: unknown): SceneJsonValue {
    return encodeFieldValue(schema, value, encodeRecorder().context, PATH);
}

function decode(schema: FieldSchema, json: SceneJsonValue): unknown {
    return decodeFieldValue(schema, json, decodeRecorder().context, PATH);
}

function floats(value: unknown): number[] {
    return Array.from(value as Float32Array);
}

function meshFrom(sourcePath: string | undefined): Mesh {
    const parsed = Mesh.parseObj(TRIANGLE_OBJ);
    return new Mesh({data: parsed.data.raw, vertCount: parsed.vertCount, triangleCount: parsed.triangleCount, materials: parsed.materials, vertexMaterial: parsed.vertexMaterial}, sourcePath);
}

describe("field value codec", () => {
    test("number: finite values as numbers, non-finite values as strings, -0 as 0", () => {
        expect(encode(field.number, 1.5)).toBe(1.5);
        expect(encode(field.number, Number.NaN)).toBe("NaN");
        expect(encode(field.number, Number.POSITIVE_INFINITY)).toBe("Infinity");
        expect(encode(field.number, Number.NEGATIVE_INFINITY)).toBe("-Infinity");
        expect(Object.is(encode(field.number, -0), 0)).toBe(true);
        expect(decode(field.number, 1.5)).toBe(1.5);
        expect(Number.isNaN(decode(field.number, "NaN") as number)).toBe(true);
        expect(decode(field.number, "Infinity")).toBe(Number.POSITIVE_INFINITY);
        expect(decode(field.number, "-Infinity")).toBe(Number.NEGATIVE_INFINITY);
    });

    test("number errors name the field path", () => {
        expect(() => decode(field.number, "fast")).toThrow(`Scene field ${PATH}: expected a number, "NaN", "Infinity" or "-Infinity", got "fast"`);
        expect(() => encode(field.number, "fast")).toThrow(`Scene field ${PATH}: expected a number`);
    });

    test("integer", () => {
        expect(encode(field.integer, 7)).toBe(7);
        expect(decode(field.integer, 7)).toBe(7);
        expect(() => encode(field.integer, 7.5)).toThrow(`${PATH}: expected a whole number, got 7.5`);
        expect(() => decode(field.integer, "Infinity")).toThrow(`${PATH}: expected a whole number`);
    });

    test("boolean", () => {
        expect(encode(field.boolean, false)).toBe(false);
        expect(decode(field.boolean, true)).toBe(true);
        expect(() => decode(field.boolean, "yes")).toThrow(`${PATH}: expected true or false, got "yes"`);
    });

    test("string, and nullable string as null", () => {
        expect(encode(field.string, "#")).toBe("#");
        expect(decode(field.string, "#")).toBe("#");
        expect(() => decode(field.string, null)).toThrow(`${PATH}: expected a string, got null`);
        expect(encode(field.nullableString, undefined)).toBe(null);
        expect(decode(field.nullableString, null)).toBeUndefined();
        expect(() => encode(field.string, undefined)).toThrow(`${PATH}: expected a string`);
    });

    test("textLines are copied both ways", () => {
        const lines = ["ab", "cd"];
        const encoded = encode(field.textLines, lines);
        expect(encoded).toEqual(lines);
        expect(encoded === lines).toBe(false);
        expect(decode(field.textLines, ["x"])).toEqual(["x"]);
        expect(() => decode(field.textLines, ["x", 1])).toThrow(`${PATH}: expected an array of strings`);
    });

    test("vec3 with non-finite elements, and element errors named by index", () => {
        expect(encode(field.vec3, Vec3.alloc(1, Number.NaN, Number.NEGATIVE_INFINITY))).toEqual([1, "NaN", "-Infinity"]);
        const decoded = decode(field.vec3, [0.25, "Infinity", -2]);
        expect(decoded).toBeInstanceOf(Float32Array);
        expect(floats(decoded)).toEqual([0.25, Number.POSITIVE_INFINITY, -2]);
        expect(() => decode(field.vec3, [1, 2])).toThrow(`${PATH}: expected an array of 3 numbers, got [1,2]`);
        expect(() => decode(field.vec3, [1, "x", 3])).toThrow(`Scene field ${PATH}[1]: expected a number`);
        expect(() => encode(field.vec3, Vec4.alloc())).toThrow(`${PATH}: expected 3 numbers`);
    });

    test("vector elements save as the shortest decimal of their float32, which loads back to the same float32", () => {
        const position = Vec3.alloc(-1.1, 0.4, 3.3);
        const encoded = encode(field.vec3, position);
        expect(encoded).toEqual([-1.1, 0.4, 3.3]);
        expect(floats(decode(field.vec3, encoded))).toEqual(floats(position));
    });

    test("rotation keeps the quaternion exactly, normalized or not", () => {
        const q = Vec4.alloc(0, 0, 0.6, 0.8);
        expect(encode(field.rotation, q)).toEqual([0, 0, 0.6, 0.8]);
        expect(floats(decode(field.rotation, encode(field.rotation, q)))).toEqual([0, 0, Vec.z(q), Vec.w(q)]);
        expect(floats(decode(field.rotation, [0, 0, 2, 0]))).toEqual([0, 0, 2, 0]);
        expect(() => decode(field.rotation, [0, 0, 1])).toThrow(`${PATH}: expected an array of 4 numbers`);
    });

    test("rgb as #rrggbb", () => {
        expect(encode(field.rgb, 0x12ABEF)).toBe("#12abef");
        expect(encode(field.rgb, 0x000001)).toBe("#000001");
        expect(decode(field.rgb, "#12ABEF")).toBe(0x12ABEF);
        expect(() => decode(field.rgb, "red")).toThrow(`${PATH}: expected a "#rrggbb" colour, got "red"`);
        expect(() => decode(field.rgb, "#12abeg")).toThrow(`${PATH}: expected a "#rrggbb" colour`);
        expect(() => encode(field.rgb, 0x1000000)).toThrow(`${PATH}: expected a packed 0xRRGGBB colour`);
    });

    test("textColor as default, palette index or #rrggbb", () => {
        expect(encode(field.textColor, TextColor.DEFAULT)).toBe("default");
        expect(encode(field.textColor, TextColor.BRIGHT_RED)).toEqual({palette: 9});
        expect(encode(field.textColor, TextColor.rgb(1, 2, 3))).toBe("#010203");
        expect(decode(field.textColor, "default")).toBe(TextColor.DEFAULT);
        expect(decode(field.textColor, {palette: 9})).toBe(TextColor.BRIGHT_RED);
        expect(decode(field.textColor, "#010203")).toBe(TextColor.rgb(1, 2, 3));
        expect(() => decode(field.textColor, {palette: 300})).toThrow(`Scene field ${PATH}.palette: expected a whole number in [0, 255], got 300`);
        expect(() => decode(field.textColor, "blue")).toThrow(`${PATH}: expected "default", {"palette": n} or "#rrggbb"`);
        expect(() => encode(field.textColor, -1)).toThrow(`${PATH}: expected a TextColor`);
    });

    test("enum by member name", () => {
        expect(encode(field.faceCulling, FaceCulling.None)).toBe("None");
        expect(decode(field.faceCulling, "FrontFaces")).toBe(FaceCulling.FrontFaces);
        expect(() => decode(field.faceCulling, "Sideways")).toThrow(`${PATH}: expected one of "BackFaces", "FrontFaces", "None", got "Sideways"`);
        expect(() => encode(field.faceCulling, 7)).toThrow(`${PATH}: expected one of 0, 1, 2, got 7`);
    });

    test("entity: null for none, scene ids both ways, dangling references reported as null", () => {
        const recorder = encodeRecorder();
        expect(encodeFieldValue(field.entity, NULL_ENTITY, recorder.context, PATH)).toBe(null);
        expect(encodeFieldValue(field.entity, KNOWN_ENTITY, recorder.context, PATH)).toBe(KNOWN_SCENE_ID);
        expect(encodeFieldValue(field.entity, UNKNOWN_ENTITY, recorder.context, PATH)).toBe(null);
        expect(recorder.dangling).toEqual([PATH]);

        const decoder = decodeRecorder();
        expect(decodeFieldValue(field.entity, null, decoder.context, PATH)).toBe(NULL_ENTITY);
        expect(decodeFieldValue(field.entity, KNOWN_SCENE_ID, decoder.context, PATH)).toBe(KNOWN_ENTITY);
        expect(decodeFieldValue(field.entity, UNKNOWN_SCENE_ID, decoder.context, PATH)).toBe(NULL_ENTITY);
        expect(decoder.dangling).toEqual([PATH]);
        expect(() => decode(field.entity, 0)).toThrow(`${PATH}: expected an entity id (a whole number >= 1) or null, got 0`);
        expect(() => decode(field.entity, "3")).toThrow(`${PATH}: expected an entity id`);
    });

    test("mesh by path; a mesh without one is reported unsaved and saved as null", () => {
        const recorder = encodeRecorder();
        expect(encodeFieldValue(field.mesh, undefined, recorder.context, PATH)).toBe(null);
        expect(encodeFieldValue(field.mesh, meshFrom("models/tri.obj"), recorder.context, PATH)).toEqual({path: "models/tri.obj"});
        expect(encodeFieldValue(field.mesh, meshFrom(undefined), recorder.context, PATH)).toBe(null);
        expect(recorder.unsaved).toEqual([PATH]);
        expect(() => encode(field.mesh, "models/tri.obj")).toThrow(`${PATH}: expected a Mesh or undefined`);

        const loaded = meshFrom("models/tri.obj");
        const requested: string[] = [];
        const assets: SceneAssetLoader = {
            get loadOptions(): MeshLoadOptions {
                throw new Error("no image files");
            },
            loadCached<A>(kind: string, path: string): A {
                requested.push(path);
                return loaded as unknown as A;
            },
            loadPrefab: path => {
                throw new Error(`no prefab ${path}`);
            },
            isPrefabLoaded: path => {
                throw new Error(`no prefab ${path}`);
            },
            reloadPrefab: path => {
                throw new Error(`no prefab ${path}`);
            },
            loadText: path => {
                throw new Error(`no text ${path}`);
            },
            loadDataAsset: path => {
                throw new Error(`no data asset ${path}`);
            },
        };
        expect(decodeFieldValue(field.mesh, {path: "models/tri.obj"}, decodeRecorder(assets).context, PATH)).toBe(loaded);
        expect(requested).toEqual(["models/tri.obj"]);
        expect(decode(field.mesh, null)).toBeUndefined();
        expect(() => decode(field.mesh, {path: "models/tri.obj"})).toThrow(`Scene field ${PATH}: loading "models/tri.obj" needs an asset loader`);
        expect(() => decode(field.mesh, {path: ""})).toThrow(`Scene field ${PATH}.path: expected a non-empty file path`);
        expect(() => decodeFieldValue(field.spriteImage, {path: "a.png"}, decodeRecorder(assets).context, PATH)).toThrow(`Scene field ${PATH}: could not load "a.png": no image files`);
    });

    test("spriteImage inline as base64 RGBA, or by path", () => {
        const image = SpriteImage.fromPixels(2, 1, new Uint8Array([1, 2, 3, 255, 4, 5, 6, 128]));
        const encoded = encode(field.spriteImage, image);
        expect(encoded).toEqual({width: 2, height: 1, rgbaBase64: encodeBase64(image.rgba)});
        const decoder = decodeRecorder();
        const decoded = decodeFieldValue(field.spriteImage, encoded, decoder.context, PATH) as SpriteImage;
        expect(decoded.sizeX).toBe(2);
        expect(decoded.sizeY).toBe(1);
        expect(Array.from(decoded.rgba)).toEqual(Array.from(image.rgba));
        expect(decoded.sourcePath).toBeUndefined();
        expect(decodeFieldValue(field.spriteImage, encoded, decoder.context, PATH)).toBe(decoded);
        expect(encode(field.spriteImage, undefined)).toBe(null);
        expect(decode(field.spriteImage, null)).toBeUndefined();
    });

    test("a spriteImage made from a sprite pattern saves inline as its rows and palette and decodes back to the same pixels", () => {
        const recorder = encodeRecorder();
        const image = spritePatternImage(["#.", ".o"], [new SpritePatternColor("#", PATTERN_RGB), new SpritePatternColor("o", OTHER_PATTERN_RGB)]);
        const encoded = encodeFieldValue(field.spriteImage, image, recorder.context, PATH);
        expect(encoded).toEqual({rows: ["#.", ".o"], palette: [{char: "#", rgb: "#40e0ff"}, {char: "o", rgb: "#102030"}]});
        expect(recorder.unsaved).toEqual([]);
        const decoded = decode(field.spriteImage, encoded) as SpriteImage;
        expect([decoded.sizeX, decoded.sizeY, decoded.sourcePath]).toEqual([2, 2, undefined]);
        expect(Array.from(decoded.rgba)).toEqual(Array.from(image.rgba));
        expect(encode(field.spriteImage, decoded)).toEqual(encoded);
        expect(encode(field.spriteImage, SpriteImage.fromPattern(["#"], {"#": PATTERN_RGB}))).toEqual({width: 1, height: 1, rgbaBase64: encodeBase64(SpriteImage.solid(1, 1, PATTERN_RGB).rgba)});
    });

    test("an inline spriteImage keeps its pixels per unit, as pixels and as a pattern", () => {
        const pixels = SpriteImage.fromPixels(2, 1, new Uint8Array(8), 2);
        const pattern = SpriteImage.fromPatternSource({rows: ["##"], palette: [new SpritePatternColor("#", PATTERN_RGB)], pixelsPerUnit: 2});
        for (const image of [pixels, pattern]) {
            const encoded = encode(field.spriteImage, image) as SceneJsonObject;
            expect(encoded.pixelsPerUnit).toBe(2);
            expect((decode(field.spriteImage, encoded) as SpriteImage).pixelsPerUnit).toBe(2);
            const decoder = decodeRecorder(), plain = {...encoded, pixelsPerUnit: 1};
            expect(decodeFieldValue(field.spriteImage, encoded, decoder.context, PATH)).not.toBe(decodeFieldValue(field.spriteImage, plain, decoder.context, PATH));
            expect(() => decode(field.spriteImage, {...encoded, pixelsPerUnit: -1})).toThrow(`Scene field ${PATH}.pixelsPerUnit: expected a finite number above 0, got -1`);
        }
    });

    test("equal inline patterns decode to one shared image within a decode context and to separate images across contexts", () => {
        const pattern = {rows: ["#"], palette: [{char: "#", rgb: "#40e0ff"}]};
        const reordered = {palette: [{rgb: "#40e0ff", char: "#"}], rows: ["#"]};
        const decoder = decodeRecorder();
        const first = decodeFieldValue(field.spriteImage, pattern, decoder.context, PATH);
        expect(decodeFieldValue(field.spriteImage, reordered, decoder.context, PATH)).toBe(first);
        expect(decodeFieldValue(field.spriteImage, {rows: ["##"], palette: pattern.palette}, decoder.context, PATH)).not.toBe(first);
        expect(decodeFieldValue(field.spriteImage, pattern, decodeRecorder().context, PATH)).not.toBe(first);
    });

    test("a spriteImage loaded from a pattern file saves as its path", () => {
        const image = SpriteImage.fromPatternSource({rows: ["#"], palette: [new SpritePatternColor("#", PATTERN_RGB)]}, PATTERN_FILE_PATH);
        expect(encode(field.spriteImage, image)).toEqual({path: PATTERN_FILE_PATH});
    });

    test("inline pattern errors name the field path", () => {
        expect(() => decode(field.spriteImage, {rows: ["#", 3], palette: []})).toThrow(`Scene field ${PATH}.rows: expected an array of strings, got ["#",3]`);
        expect(() => decode(field.spriteImage, {rows: ["#"]})).toThrow(`Scene field ${PATH}.palette: expected an array, got nothing`);
        expect(() => decode(field.spriteImage, {rows: [], palette: ["#"]})).toThrow(`Scene field ${PATH}.palette[0]: expected an object with "char" and "rgb", got "#"`);
        expect(() => decode(field.spriteImage, {rows: [], palette: [{char: 1, rgb: "#000000"}]})).toThrow(`Scene field ${PATH}.palette[0].char: expected a string, got 1`);
        expect(() => decode(field.spriteImage, {rows: [], palette: [{char: "#", rgb: "#00000"}]})).toThrow(`Scene field ${PATH}.palette[0].rgb: expected a "#rrggbb" colour, got "#00000"`);
    });

    test("spriteImage errors name the field path", () => {
        expect(() => decode(field.spriteImage, {width: 2, height: 2, rgbaBase64: encodeBase64(new Uint8Array(4))})).toThrow(`Scene field ${PATH}.rgbaBase64: expected 16 bytes for 2x2, got 4`);
        expect(() => decode(field.spriteImage, {width: 1, height: 1, rgbaBase64: "AA!A"})).toThrow(`Scene field ${PATH}.rgbaBase64: base64 text has an invalid character "!"`);
        expect(() => decode(field.spriteImage, {width: -1, height: 1, rgbaBase64: ""})).toThrow(`Scene field ${PATH}.width: expected a whole number >= 0`);
        expect(() => decode(field.spriteImage, {pixels: []})).toThrow(`Scene field ${PATH}: expected {"path": "<file>"}`);
    });

    test("base64 round-trips every length and byte value", () => {
        for (let length = 0; length <= LONGEST_BASE64_TEST_LENGTH; length++) {
            const bytes = new Uint8Array(length).map((_, i) => (i * 97 + length * 13) % BYTE_VALUES);
            expect(Array.from(decodeBase64(encodeBase64(bytes)))).toEqual(Array.from(bytes));
        }
        const everyByte = new Uint8Array(BYTE_VALUES).map((_, i) => i);
        expect(Array.from(decodeBase64(encodeBase64(everyByte)))).toEqual(Array.from(everyByte));
        expect(encodeBase64(new Uint8Array([0xFB, 0xFF]))).toBe("+/8=");
        expect(() => decodeBase64("abc")).toThrow("multiple of 4");
    });
});

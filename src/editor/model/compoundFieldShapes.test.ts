import {describe, expect, test} from "../../engine/testing/harness";
import type {EditorFieldTypeDescription} from "../editorProtocol";
import {fieldShapeKey, INLINE_ASSET_SHAPE_PREFIX, MIXED_LENGTH_SHAPE, NULL_STRUCT_SHAPE, PLAIN_SHAPE} from "./compoundFieldShapes";

const POINT: EditorFieldTypeDescription = {kind: "struct", nullable: true, fields: [{key: "x", kind: "number"}, {key: "tags", kind: "list", element: {kind: "string", nullable: false}, elementDefault: ""}]};
const POINTS: EditorFieldTypeDescription = {kind: "list", element: POINT, elementDefault: {x: 0, tags: []}};
const PATTERN: EditorFieldTypeDescription = {kind: "struct", typeName: "SpritePattern", fields: [{key: "rows", kind: "textLines"}, {key: "palette", kind: "list", element: {kind: "string", nullable: false}, elementDefault: ""}]};
const IMAGE: EditorFieldTypeDescription = {kind: "asset", assetType: "image", editableStruct: PATTERN};

describe("compound field shapes", () => {
    test("plain fields have no shape and a list's shape follows its length and its items' shapes", () => {
        expect(fieldShapeKey({kind: "number"}, [1, 2])).toBe(PLAIN_SHAPE);
        expect(fieldShapeKey(POINTS, [[{x: 1, tags: ["a"]}, null]])).toBe(`[2:{,[1:]},${NULL_STRUCT_SHAPE}]`);
        expect(fieldShapeKey(POINTS, [[{x: 1, tags: ["a", "b"]}]])).not.toBe(fieldShapeKey(POINTS, [[{x: 1, tags: ["a"]}]]));
    });

    test("lists of different lengths across the selection have the mixed shape, and a struct is null only when every value is", () => {
        expect(fieldShapeKey(POINTS, [[], [{x: 1, tags: []}]])).toBe(MIXED_LENGTH_SHAPE);
        expect(fieldShapeKey(POINT, [null, null])).toBe(NULL_STRUCT_SHAPE);
        expect(fieldShapeKey(POINT, [null, {x: 1, tags: []}])).toBe(`{,${MIXED_LENGTH_SHAPE}}`);
    });

    test("an asset field is plain while it names a file and takes its inline struct's shape while it holds an editable inline value", () => {
        expect(fieldShapeKey(IMAGE, [{path: "art/ring.png"}])).toBe(PLAIN_SHAPE);
        expect(fieldShapeKey(IMAGE, [{rows: ["#"], palette: ["a"]}])).toBe(`${INLINE_ASSET_SHAPE_PREFIX}{,[1:]}`);
        expect(fieldShapeKey(IMAGE, [{rows: ["#"], palette: ["a", "b"]}])).not.toBe(fieldShapeKey(IMAGE, [{rows: ["#"], palette: ["a"]}]));
        expect(fieldShapeKey(IMAGE, [{rows: ["#"], palette: []}, {path: "art/ring.png"}])).toBe(PLAIN_SHAPE);
    });
});

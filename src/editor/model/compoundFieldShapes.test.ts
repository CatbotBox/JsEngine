import {describe, expect, test} from "../../engine/testing/harness";
import type {EditorFieldTypeDescription} from "../editorProtocol";
import {fieldShapeKey, MIXED_LENGTH_SHAPE, NULL_STRUCT_SHAPE, PLAIN_SHAPE} from "./compoundFieldShapes";

const POINT: EditorFieldTypeDescription = {kind: "struct", nullable: true, fields: [{key: "x", kind: "number"}, {key: "tags", kind: "list", element: {kind: "string", nullable: false}, elementDefault: ""}]};
const POINTS: EditorFieldTypeDescription = {kind: "list", element: POINT, elementDefault: {x: 0, tags: []}};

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
});

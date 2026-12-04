import type {Entity} from "@jsengine/engine/core";
import type {EditorComponentDescription} from "../../editorProtocol";
import type {FakeInspectedWorld} from "../../model/fakeInspectedWorld";

export const SPRITE = "Sprite";
export const TRANSFORM = "Transform";
export const LABEL = "Label";
export const LINK = "Link";
export const QUARTER_TURN_Z: readonly number[] = [0, 0, Math.SQRT1_2, Math.SQRT1_2];
export const IDENTITY_ROTATION: readonly number[] = [0, 0, 0, 1];

const FIELDS_PERSISTENCE = "fields";
const GAME_CATEGORY = "Game";
const NOT_INFERRED = false;

export function schema(typeName: string, fields: EditorComponentDescription["fields"]): EditorComponentDescription {
    return {typeName, persistence: FIELDS_PERSISTENCE, fields, inferred: NOT_INFERRED, category: GAME_CATEGORY};
}

export const INSPECTED_SCHEMAS: readonly EditorComponentDescription[] = [
    schema(SPRITE, [
        {key: "enabled", kind: "boolean"},
        {key: "opacity", kind: "number", options: {min: 0, max: 1}},
        {key: "layer", kind: "integer"},
        {key: "tint", kind: "rgb"},
        {key: "flip", kind: "boolean"},
        {key: "blend", kind: "enum", enumNames: ["normal", "add", "multiply"]},
    ]),
    schema(TRANSFORM, [
        {key: "position", kind: "vec3"},
        {key: "pivot", kind: "vec2"},
        {key: "rotation", kind: "rotation"},
    ]),
    schema(LABEL, [
        {key: "text", kind: "string", nullable: false},
        {key: "color", kind: "textColor"},
    ]),
    schema(LINK, [
        {key: "target", kind: "entity", nullable: true},
        {key: "points", kind: "list", element: {kind: "number"}, elementDefault: 0},
    ]),
];

export function addSampleEntity(world: FakeInspectedWorld, name: string, x: number, opacity: number): Entity {
    return world.addInspected(name, [
        {typeName: SPRITE, fields: {enabled: true, opacity, layer: 2, tint: "#ff8800", flip: false, blend: "add"}},
        {typeName: TRANSFORM, fields: {position: [x, 2, 3], pivot: [0.5, 0.5], rotation: [...QUARTER_TURN_Z]}},
        {typeName: LABEL, fields: {text: "hello", color: {palette: 7}}},
    ]);
}

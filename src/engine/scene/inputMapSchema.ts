import {GamepadAxis, GamepadAxisDirection} from "../input/gamepadAxis";
import {GamepadButton} from "../input/gamepadButton";
import {GamepadAxisBinding, INPUT_MAP_RESOURCE_NAME, InputMap, InputMapAction, KeyChord} from "../input/inputMap";
import {Key} from "../input/key";
import {PointerButton} from "../input/pointerButton";
import {resourceSchema, structFields} from "./componentSchemaBuilder";
import type {NumberFieldBuildOptions} from "./componentSchemaBuilder";
import type {EnumFieldType, EnumMember, EnumValue, FieldSchema, ResourceSchema, StructFieldType} from "./fieldSchema";

export const KEY_TYPE_NAME = "Key";
export const POINTER_BUTTON_TYPE_NAME = "PointerButton";
export const KEY_CHORD_TYPE_NAME = "KeyChord";
export const INPUT_MAP_ACTION_TYPE_NAME = "InputMapAction";
export const GAMEPAD_BUTTON_TYPE_NAME = "GamepadButton";
export const GAMEPAD_AXIS_TYPE_NAME = "GamepadAxis";
export const GAMEPAD_AXIS_DIRECTION_TYPE_NAME = "GamepadAxisDirection";
export const GAMEPAD_AXIS_BINDING_TYPE_NAME = "GamepadAxisBinding";

const KEY_CHORD_KEY: keyof KeyChord & string = "key";
const GAMEPAD_AXIS_BINDING_AXIS_KEY: keyof GamepadAxisBinding & string = "axis";
const GAMEPAD_AXIS_BINDING_DIRECTION_KEY: keyof GamepadAxisBinding & string = "direction";

const FRACTION: NumberFieldBuildOptions = {min: 0, max: 1};

const POINTER_BUTTON_MEMBERS: Readonly<Record<string, PointerButton>> = {
    Left: PointerButton.Left,
    Middle: PointerButton.Middle,
    Right: PointerButton.Right,
};

function enumFieldType<V extends EnumValue>(typeName: string, members: Readonly<Record<string, V>>): EnumFieldType {
    return {kind: "enum", typeName, members: Object.keys(members).map((name): EnumMember => ({name, value: members[name]}))};
}

function numericEnumMembers(enumObject: Readonly<Record<string, string | number>>): Readonly<Record<string, number>> {
    const members: Record<string, number> = {};
    for (const name of Object.keys(enumObject)) {
        const value = enumObject[name];
        if (typeof value === "number") members[name] = value;
    }
    return members;
}

export const KEY_FIELD_TYPE: EnumFieldType = enumFieldType(KEY_TYPE_NAME, Key);
export const POINTER_BUTTON_FIELD_TYPE: EnumFieldType = enumFieldType(POINTER_BUTTON_TYPE_NAME, POINTER_BUTTON_MEMBERS);
export const GAMEPAD_BUTTON_FIELD_TYPE: EnumFieldType = enumFieldType(GAMEPAD_BUTTON_TYPE_NAME, numericEnumMembers(GamepadButton));
export const GAMEPAD_AXIS_FIELD_TYPE: EnumFieldType = enumFieldType(GAMEPAD_AXIS_TYPE_NAME, numericEnumMembers(GamepadAxis));
export const GAMEPAD_AXIS_DIRECTION_FIELD_TYPE: EnumFieldType = enumFieldType(GAMEPAD_AXIS_DIRECTION_TYPE_NAME, numericEnumMembers(GamepadAxisDirection));

const KEY_CHORD_FIELDS: readonly FieldSchema[] = [
    {key: KEY_CHORD_KEY, ...KEY_FIELD_TYPE},
    ...structFields<KeyChord>().boolean("ctrl").boolean("alt").boolean("shift").boolean("meta").build(),
];

export const KEY_CHORD_FIELD_TYPE: StructFieldType = {
    kind: "struct",
    typeName: KEY_CHORD_TYPE_NAME,
    fields: KEY_CHORD_FIELDS,
    create: () => new KeyChord(),
};

const GAMEPAD_AXIS_BINDING_FIELDS: readonly FieldSchema[] = [
    {key: GAMEPAD_AXIS_BINDING_AXIS_KEY, ...GAMEPAD_AXIS_FIELD_TYPE},
    {key: GAMEPAD_AXIS_BINDING_DIRECTION_KEY, ...GAMEPAD_AXIS_DIRECTION_FIELD_TYPE},
    ...structFields<GamepadAxisBinding>().number("threshold", FRACTION).build(),
];

export const GAMEPAD_AXIS_BINDING_FIELD_TYPE: StructFieldType = {
    kind: "struct",
    typeName: GAMEPAD_AXIS_BINDING_TYPE_NAME,
    fields: GAMEPAD_AXIS_BINDING_FIELDS,
    create: () => new GamepadAxisBinding(),
};

export const INPUT_MAP_ACTION_FIELD_TYPE: StructFieldType = {
    kind: "struct",
    typeName: INPUT_MAP_ACTION_TYPE_NAME,
    fields: structFields<InputMapAction>()
        .string("name")
        .list("keys", KEY_FIELD_TYPE)
        .list("chords", KEY_CHORD_FIELD_TYPE)
        .list("buttons", POINTER_BUTTON_FIELD_TYPE)
        .list("gamepadButtons", GAMEPAD_BUTTON_FIELD_TYPE)
        .list("gamepadAxes", GAMEPAD_AXIS_BINDING_FIELD_TYPE)
        .boolean("taps")
        .build(),
    create: () => new InputMapAction(),
};

export const INPUT_MAP_SCHEMA: ResourceSchema<InputMap> = resourceSchema(InputMap, INPUT_MAP_RESOURCE_NAME).list("actions", INPUT_MAP_ACTION_FIELD_TYPE).build();

import {ENGINE_COMPONENT_CATEGORIES} from "../scene/componentCategories";
import {resourceSchema, structFields} from "../scene/componentSchemaBuilder";
import type {IntegerFieldBuildOptions, NumberFieldBuildOptions} from "../scene/componentSchemaBuilder";
import type {ResourceSchema, StructFieldType} from "../scene/fieldSchema";
import {GAMEPAD_AXIS_FIELD_TYPE, GAMEPAD_BUTTON_FIELD_TYPE, INPUT_MAP_SCHEMA} from "../scene/inputMapSchema";
import type {SchemaEntry} from "../scene/schemaEntries";
import {GamepadLayout, GamepadLayoutAxis, GamepadLayoutButton, GamepadLayouts} from "./gamepadLayouts";
import {GamepadSettings, MIN_GAMEPAD_POLL_INTERVAL_MS} from "./gamepadSettings";
import {CHROMIUM_GAMEPAD_AXIS_LIMIT, CHROMIUM_GAMEPAD_BUTTON_LIMIT} from "./inputEvent";
import {TouchControls, TouchControlsButton} from "./touchControls";
import {touchGyroDirectionSchemaMembers, touchGyroStickSchemaMembers} from "./touchControlsGyro";
import {touchControlsOrientationSchemaMembers} from "./touchControlsOrientation";
import {touchControlsPlacementSchemaMembers} from "./touchControlsPlacement";
import {touchStickStyleSchemaMembers} from "./touchControlsStickStyle";
import {touchControlsVisibilitySchemaMembers} from "./touchControlsVisibility";

const FRACTION: NumberFieldBuildOptions = {min: 0, max: 1};
const NON_NEGATIVE_DEGREES: NumberFieldBuildOptions = {min: 0};
const NON_NEGATIVE_CSS_PX: NumberFieldBuildOptions = {min: 0};
const SHORTEST_STICK_REPEAT_INTERVAL_MS = 1;
const STICK_REPEAT_DELAY: NumberFieldBuildOptions = {min: 0};
const STICK_REPEAT_INTERVAL: NumberFieldBuildOptions = {min: SHORTEST_STICK_REPEAT_INTERVAL_MS};
const POLL_INTERVAL: NumberFieldBuildOptions = {min: MIN_GAMEPAD_POLL_INTERVAL_MS};
const FIRST_RAW_INDEX = 0;

const GAMEPAD_LAYOUTS_RESOURCE_NAME = "GamepadLayouts";
const GAMEPAD_LAYOUT_TYPE_NAME = "GamepadLayout";
const GAMEPAD_LAYOUT_BUTTON_TYPE_NAME = "GamepadLayoutButton";
const GAMEPAD_LAYOUT_AXIS_TYPE_NAME = "GamepadLayoutAxis";
const GAMEPAD_LAYOUT_BUTTON_KEY: keyof GamepadLayoutButton & string = "button";
const GAMEPAD_LAYOUT_AXIS_KEY: keyof GamepadLayoutAxis & string = "axis";
const TOUCH_CONTROLS_RESOURCE_NAME = "TouchControls";
const TOUCH_CONTROLS_BUTTON_TYPE_NAME = "TouchControlsButton";
const TOUCH_CONTROLS_BUTTON_KEY: keyof TouchControlsButton & string = "button";

export const INPUT_MAP_SCHEMA_ENTRY: SchemaEntry = {kind: "resourceSchema", build: () => INPUT_MAP_SCHEMA};

export const GAMEPAD_SETTINGS_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(GamepadSettings, "GamepadSettings").number("stickDeadzone", FRACTION).number("triggerDeadzone", FRACTION)
        .number("stickRepeatDelayMs", STICK_REPEAT_DELAY).number("stickRepeatIntervalMs", STICK_REPEAT_INTERVAL)
        .number("pollIntervalMs", POLL_INTERVAL)
        .category(ENGINE_COMPONENT_CATEGORIES.settings).build(),
};

function gamepadLayoutsSchema(): ResourceSchema<GamepadLayouts> {
    const rawButtonIndex: IntegerFieldBuildOptions = {min: FIRST_RAW_INDEX, max: CHROMIUM_GAMEPAD_BUTTON_LIMIT - 1};
    const rawAxisIndex: IntegerFieldBuildOptions = {min: FIRST_RAW_INDEX, max: CHROMIUM_GAMEPAD_AXIS_LIMIT - 1};
    const button: StructFieldType = {
        kind: "struct",
        typeName: GAMEPAD_LAYOUT_BUTTON_TYPE_NAME,
        fields: [{key: GAMEPAD_LAYOUT_BUTTON_KEY, ...GAMEPAD_BUTTON_FIELD_TYPE}, ...structFields<GamepadLayoutButton>().integer("raw", rawButtonIndex).build()],
        create: () => new GamepadLayoutButton(),
    };
    const axis: StructFieldType = {
        kind: "struct",
        typeName: GAMEPAD_LAYOUT_AXIS_TYPE_NAME,
        fields: [{key: GAMEPAD_LAYOUT_AXIS_KEY, ...GAMEPAD_AXIS_FIELD_TYPE}, ...structFields<GamepadLayoutAxis>().integer("raw", rawAxisIndex).boolean("inverted").build()],
        create: () => new GamepadLayoutAxis(),
    };
    const layout: StructFieldType = {
        kind: "struct",
        typeName: GAMEPAD_LAYOUT_TYPE_NAME,
        fields: structFields<GamepadLayout>().string("idContains").list("buttons", button).list("axes", axis).build(),
        create: () => new GamepadLayout(),
    };
    return resourceSchema(GamepadLayouts, GAMEPAD_LAYOUTS_RESOURCE_NAME).list("layouts", layout).category(ENGINE_COMPONENT_CATEGORIES.settings).build();
}

export const GAMEPAD_LAYOUTS_SCHEMA_ENTRY: SchemaEntry = {kind: "resourceSchema", build: gamepadLayoutsSchema};

function touchControlsSchema(): ResourceSchema<TouchControls> {
    const button: StructFieldType = {
        kind: "struct",
        typeName: TOUCH_CONTROLS_BUTTON_TYPE_NAME,
        fields: [{key: TOUCH_CONTROLS_BUTTON_KEY, ...GAMEPAD_BUTTON_FIELD_TYPE}, ...structFields<TouchControlsButton>().string("label").build()],
        create: () => new TouchControlsButton(),
    };
    return resourceSchema(TouchControls, TOUCH_CONTROLS_RESOURCE_NAME).enum("visibility", touchControlsVisibilitySchemaMembers())
        .boolean("leftStick").enum("leftStickStyle", touchStickStyleSchemaMembers()).boolean("rightStick").string("leftStickLabel").string("rightStickLabel").list("buttons", button).number("opacity", FRACTION)
        .enum("gyroStick", touchGyroStickSchemaMembers()).number("gyroFullTiltDegrees", NON_NEGATIVE_DEGREES).number("gyroDeadzoneDegrees", NON_NEGATIVE_DEGREES)
        .enum("gyroXDirection", touchGyroDirectionSchemaMembers()).enum("gyroYDirection", touchGyroDirectionSchemaMembers())
        .enum("placement", touchControlsPlacementSchemaMembers()).number("reservedCssPx", NON_NEGATIVE_CSS_PX)
        .enum("orientation", touchControlsOrientationSchemaMembers())
        .category(ENGINE_COMPONENT_CATEGORIES.settings).build();
}

export const TOUCH_CONTROLS_SCHEMA_ENTRY: SchemaEntry = {kind: "resourceSchema", build: touchControlsSchema};

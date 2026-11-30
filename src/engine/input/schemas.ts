import {ENGINE_COMPONENT_CATEGORIES} from "../scene/componentCategories";
import {resourceSchema} from "../scene/componentSchemaBuilder";
import type {NumberFieldBuildOptions} from "../scene/componentSchemaBuilder";
import {INPUT_MAP_SCHEMA} from "../scene/inputMapSchema";
import type {SchemaEntry} from "../scene/schemaEntries";
import {GamepadSettings} from "./gamepadSettings";

const FRACTION: NumberFieldBuildOptions = {min: 0, max: 1};

export const INPUT_MAP_SCHEMA_ENTRY: SchemaEntry = {kind: "resourceSchema", build: () => INPUT_MAP_SCHEMA};

export const GAMEPAD_SETTINGS_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(GamepadSettings, "GamepadSettings").number("stickDeadzone", FRACTION).number("triggerDeadzone", FRACTION)
        .category(ENGINE_COMPONENT_CATEGORIES.settings).build(),
};

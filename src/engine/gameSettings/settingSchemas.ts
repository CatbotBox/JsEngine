import {ENGINE_COMPONENT_CATEGORIES} from "../scene/componentCategories";
import {componentSchema} from "../scene/componentSchemaBuilder";
import type {IntegerFieldBuildOptions} from "../scene/componentSchemaBuilder";
import type {SchemaEntry} from "../scene/schemaEntries";
import {SettingKind, SettingRow, SettingValue} from "./settingComponents";

const NON_NEGATIVE: IntegerFieldBuildOptions = {min: 0};

export const SETTING_ROW_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(SettingRow, "SettingRow").string("field").enum("kind", SettingKind).number("step", NON_NEGATIVE).number("min").number("max").integer("decimals", NON_NEGATIVE)
        .textLines("choices").string("format").string("onText").string("offText").category(ENGINE_COMPONENT_CATEGORIES.settings).build(),
};

export const SETTING_VALUE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(SettingValue, "SettingValue").category(ENGINE_COMPONENT_CATEGORIES.settings).build(),
};

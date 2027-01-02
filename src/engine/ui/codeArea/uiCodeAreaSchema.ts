import {ENGINE_COMPONENT_CATEGORIES} from "../../scene/componentCategories";
import {componentSchema} from "../../scene/componentSchemaBuilder";
import type {SchemaEntry} from "../../scene/schemaEntries";
import {UiCodeArea} from "./uiCodeArea";
import {UiCodeAreaState} from "./uiCodeAreaState";

export const UI_CODE_AREA_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiCodeArea, "UiCodeArea").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_CODE_AREA_STATE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiCodeAreaState, "UiCodeAreaState").implied().category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

import {ENGINE_COMPONENT_CATEGORIES} from "../../scene/componentCategories";
import {componentSchema} from "../../scene/componentSchemaBuilder";
import type {SchemaEntry} from "../../scene/schemaEntries";
import {UiTextArea} from "./uiTextArea";
import {UiTextAreaState} from "./uiTextAreaState";

export const UI_TEXT_AREA_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiTextArea, "UiTextArea").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_TEXT_AREA_STATE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiTextAreaState, "UiTextAreaState").implied().category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

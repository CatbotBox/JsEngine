import {ENGINE_COMPONENT_CATEGORIES} from "../../scene/componentCategories";
import {componentSchema} from "../../scene/componentSchemaBuilder";
import type {SchemaEntry} from "../../scene/schemaEntries";
import {UiLines} from "./uiLines";

export const UI_LINES_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiLines, "UiLines").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

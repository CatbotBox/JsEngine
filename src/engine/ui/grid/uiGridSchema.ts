import {ENGINE_COMPONENT_CATEGORIES} from "../../scene/componentCategories";
import {componentSchema} from "../../scene/componentSchemaBuilder";
import type {SchemaEntry} from "../../scene/schemaEntries";
import {UiGrid} from "./uiGrid";

export const UI_GRID_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiGrid, "UiGrid").number("cellWidth").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

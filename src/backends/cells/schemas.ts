import {ENGINE_COMPONENT_CATEGORIES} from "../../engine/scene/componentCategories";
import {resourceSchema} from "../../engine/scene/componentSchemaBuilder";
import type {SchemaEntry} from "../../engine/scene/schemaEntries";
import {CellRenderSettings} from "./cellRenderSettings";

export const CELL_RENDER_SETTINGS_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(CellRenderSettings, "CellRenderSettings")
        .string("backgroundGlyph")
        .textColor("backgroundGlyphColor")
        .textColor("backgroundColor")
        .category(ENGINE_COMPONENT_CATEGORIES.settings)
        .build(),
};

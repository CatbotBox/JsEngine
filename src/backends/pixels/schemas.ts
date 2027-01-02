import {ENGINE_COMPONENT_CATEGORIES} from "../../engine/scene/componentCategories";
import {resourceSchema} from "../../engine/scene/componentSchemaBuilder";
import type {SchemaEntry} from "../../engine/scene/schemaEntries";
import {PixelRenderSettings} from "./pixelRenderSettings";

export const PIXEL_RENDER_SETTINGS_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(PixelRenderSettings, "PixelRenderSettings")
        .rgb("backgroundColor")
        .number("pixelsPerScreenUnitX")
        .number("fitWidthUnits")
        .number("fitHeightUnits")
        .number("fitAreaSquareUnits")
        .category(ENGINE_COMPONENT_CATEGORIES.settings)
        .build(),
};

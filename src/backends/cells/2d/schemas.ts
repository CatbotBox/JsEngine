import {ENGINE_COMPONENT_CATEGORIES} from "../../../engine/scene/componentCategories";
import {resourceSchema} from "../../../engine/scene/componentSchemaBuilder";
import type {SchemaEntry} from "../../../engine/scene/schemaEntries";
import {SpriteCellPassSettings} from "./spriteCellPassSettings";

export const SPRITE_CELL_PASS_SETTINGS_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(SpriteCellPassSettings, "SpriteCellPassSettings")
        .number("maxDepthFade")
        .integer("colorQuantMask")
        .rgb("backgroundColor")
        .boolean("halfBlockCells")
        .category(ENGINE_COMPONENT_CATEGORIES.settings)
        .build(),
};

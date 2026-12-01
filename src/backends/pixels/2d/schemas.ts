import {ENGINE_COMPONENT_CATEGORIES} from "../../../engine/scene/componentCategories";
import {resourceSchema} from "../../../engine/scene/componentSchemaBuilder";
import type {SchemaEntry} from "../../../engine/scene/schemaEntries";
import {SpritePixelPassSettings} from "./spritePixelPassSettings";

export const SPRITE_PIXEL_PASS_SETTINGS_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(SpritePixelPassSettings, "SpritePixelPassSettings")
        .number("maxDepthFade")
        .category(ENGINE_COMPONENT_CATEGORIES.settings)
        .build(),
};

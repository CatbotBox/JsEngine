import {AUDIO_CLIP_ASSET_TYPE_NAME} from "../../audio/audioClip";
import {ENGINE_COMPONENT_CATEGORIES} from "../../scene/componentCategories";
import {componentSchema} from "../../scene/componentSchemaBuilder";
import type {NumberFieldBuildOptions} from "../../scene/componentSchemaBuilder";
import type {SchemaEntry} from "../../scene/schemaEntries";
import {UiAudioPreview} from "./uiAudioPreview";

const NON_NEGATIVE: NumberFieldBuildOptions = {min: 0};

export const UI_AUDIO_PREVIEW_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiAudioPreview, "UiAudioPreview").asset("clip", AUDIO_CLIP_ASSET_TYPE_NAME).number("volume", NON_NEGATIVE).string("bus")
        .string("playText").string("stopText").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

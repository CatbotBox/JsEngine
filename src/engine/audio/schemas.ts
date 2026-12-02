import {assetPreloadPolicySchemaMembers} from "../scene/assetPreloadPolicySchema";
import {ENGINE_COMPONENT_CATEGORIES} from "../scene/componentCategories";
import {componentSchema, resourceSchema, structFields} from "../scene/componentSchemaBuilder";
import type {NumberFieldBuildOptions} from "../scene/componentSchemaBuilder";
import type {StructFieldType} from "../scene/fieldSchema";
import type {SchemaEntry} from "../scene/schemaEntries";
import {AUDIO_CLIP_ASSET_TYPE, AUDIO_CLIP_ASSET_TYPE_NAME} from "./audioClip";
import {AudioListener} from "./audioListener";
import {AudioBus, AudioMixer} from "./audioMixer";
import {AudioOneShot} from "./audioOneShot";
import {AudioSource} from "./audioSource";
import {audioWhenNotLoadedSchemaMembers} from "./audioWhenNotLoaded";

const NON_NEGATIVE: NumberFieldBuildOptions = {min: 0};

export const AUDIO_BUS_TYPE_NAME = "AudioBus";

export function audioBusFieldType(): StructFieldType {
    return {
        kind: "struct",
        typeName: AUDIO_BUS_TYPE_NAME,
        fields: structFields<AudioBus>().string("name").number("volume", NON_NEGATIVE).boolean("muted").build(),
        create: () => new AudioBus(),
    };
}

export const AUDIO_CLIP_ASSET_TYPE_ENTRY: SchemaEntry = {kind: "assetType", type: AUDIO_CLIP_ASSET_TYPE};

export const AUDIO_SOURCE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(AudioSource, "AudioSource").asset("clip", AUDIO_CLIP_ASSET_TYPE_NAME, {preloadField: "preload"})
        .enum("preload", assetPreloadPolicySchemaMembers()).enum("whenNotLoaded", audioWhenNotLoadedSchemaMembers())
        .number("volume", NON_NEGATIVE).number("pitch", NON_NEGATIVE).boolean("loop").boolean("playOnEnable").string("bus")
        .boolean("spatial").number("minDistanceUnits", NON_NEGATIVE).number("maxDistanceUnits", NON_NEGATIVE)
        .category(ENGINE_COMPONENT_CATEGORIES.audio).build(),
};

export const AUDIO_ONE_SHOT_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(AudioOneShot, "AudioOneShot").asset("clip", AUDIO_CLIP_ASSET_TYPE_NAME, {preloadField: "preload"})
        .enum("preload", assetPreloadPolicySchemaMembers()).enum("whenNotLoaded", audioWhenNotLoadedSchemaMembers())
        .number("volume", NON_NEGATIVE).number("pitch", NON_NEGATIVE).string("bus")
        .boolean("spatial").number("minDistanceUnits", NON_NEGATIVE).number("maxDistanceUnits", NON_NEGATIVE)
        .category(ENGINE_COMPONENT_CATEGORIES.audio).build(),
};

export const AUDIO_LISTENER_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(AudioListener, "AudioListener").boolean("ignoreZ").category(ENGINE_COMPONENT_CATEGORIES.audio).build(),
};

export const AUDIO_MIXER_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(AudioMixer, "AudioMixer").number("volume", NON_NEGATIVE).boolean("muted").list("buses", audioBusFieldType())
        .category(ENGINE_COMPONENT_CATEGORIES.audio).build(),
};

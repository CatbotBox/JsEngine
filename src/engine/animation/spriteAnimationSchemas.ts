import {ENGINE_COMPONENT_CATEGORIES} from "../scene/componentCategories";
import {componentSchema} from "../scene/componentSchemaBuilder";
import type {SchemaEntry} from "../scene/schemaEntries";
import {SPRITE_ANIMATION_ASSET_TYPE, SPRITE_ANIMATION_ASSET_TYPE_NAME} from "./spriteAnimationAssetType";
import {SpriteAnimator} from "./spriteAnimator";

export const ANIMATION_CLIP_TYPE_NAME = "AnimationClip";

export const SPRITE_ANIMATOR_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(SpriteAnimator, "SpriteAnimator").asset("animation", SPRITE_ANIMATION_ASSET_TYPE_NAME).string("clip", {typeName: ANIMATION_CLIP_TYPE_NAME}).number("speed").boolean("playing").number("timeMs")
        .category(ENGINE_COMPONENT_CATEGORIES.animation).build(),
};

export const SPRITE_ANIMATION_ASSET_TYPE_ENTRY: SchemaEntry = {kind: "assetType", type: SPRITE_ANIMATION_ASSET_TYPE};

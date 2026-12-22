import type {ComponentCtor} from "../core/componentType";
import {ENGINE_COMPONENT_CATEGORIES} from "../scene/componentCategories";
import {componentSchema} from "../scene/componentSchemaBuilder";
import type {FieldKey, NumberFieldBuildOptions} from "../scene/componentSchemaBuilder";
import type {ComponentSchema, EnumValue} from "../scene/fieldSchema";
import type {SchemaEntry} from "../scene/schemaEntries";
import {EASE_CURVE_ASSET_TYPE_NAME} from "./easeCurveAssetType";
import {EASE_SCHEMA_MEMBERS} from "./easing";
import {loopModeSchemaMembers} from "./loopModeSchema";
import type {TweenComponent} from "./tweenComponent";
import type {TweenCurveComponent} from "./tweenCurveComponent";
import {TWEEN_END_SCHEMA_MEMBERS} from "./tweenEnd";
import {TweenPosition} from "./tweenPosition";
import {TweenPositionCurve} from "./tweenPositionCurve";
import {TweenRotation} from "./tweenRotation";
import {TweenRotationCurve} from "./tweenRotationCurve";
import {TweenScale} from "./tweenScale";
import {TweenScaleCurve} from "./tweenScaleCurve";
import {TweenSpriteOpacity} from "./tweenSpriteOpacity";
import {TweenSpriteOpacityCurve} from "./tweenSpriteOpacityCurve";
import {TweenSpriteTint} from "./tweenSpriteTint";
import {TweenSpriteTintCurve} from "./tweenSpriteTintCurve";
import {TweenUiImageOpacity} from "./tweenUiImageOpacity";
import {TweenUiImageOpacityCurve} from "./tweenUiImageOpacityCurve";
import {TweenUiImageTint} from "./tweenUiImageTint";
import {TweenUiImageTintCurve} from "./tweenUiImageTintCurve";
import {TweenUiOffset} from "./tweenUiOffset";
import {TweenUiOffsetCurve} from "./tweenUiOffsetCurve";

const NON_NEGATIVE: NumberFieldBuildOptions = {min: 0};
const UNIT_INTERVAL: NumberFieldBuildOptions = {min: 0, max: 1};

interface TweenTimingFieldsBuilder {
    boolean(key: FieldKey<TweenComponent, boolean>): TweenTimingFieldsBuilder;

    number(key: FieldKey<TweenComponent, number>, options?: NumberFieldBuildOptions): TweenTimingFieldsBuilder;

    enum<V extends EnumValue>(key: FieldKey<TweenComponent, V>, members: Readonly<Record<string, V>>): TweenTimingFieldsBuilder;
}

function withTweenTimingFields<B extends TweenTimingFieldsBuilder>(builder: B): B {
    builder.boolean("fromCurrent").number("durationMs", NON_NEGATIVE).number("delayMs", NON_NEGATIVE)
        .enum("ease", EASE_SCHEMA_MEMBERS).enum("loop", loopModeSchemaMembers()).number("speed").enum("onComplete", TWEEN_END_SCHEMA_MEMBERS)
        .number("elapsedMs", NON_NEGATIVE).boolean("finished");
    return builder;
}

function tweenCurveSchema(ctor: ComponentCtor<TweenCurveComponent>, name: string): ComponentSchema<TweenCurveComponent> {
    return componentSchema(ctor, name).asset("curve", EASE_CURVE_ASSET_TYPE_NAME).category(ENGINE_COMPONENT_CATEGORIES.animation).build();
}

export const TWEEN_POSITION_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => withTweenTimingFields(componentSchema(TweenPosition, "TweenPosition").vec3("from").vec3("to"))
        .category(ENGINE_COMPONENT_CATEGORIES.animation).build(),
};

export const TWEEN_SCALE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => withTweenTimingFields(componentSchema(TweenScale, "TweenScale").vec3("from").vec3("to"))
        .category(ENGINE_COMPONENT_CATEGORIES.animation).build(),
};

export const TWEEN_ROTATION_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => withTweenTimingFields(componentSchema(TweenRotation, "TweenRotation").rotation("from").rotation("to"))
        .category(ENGINE_COMPONENT_CATEGORIES.animation).build(),
};

export const TWEEN_SPRITE_TINT_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => withTweenTimingFields(componentSchema(TweenSpriteTint, "TweenSpriteTint").rgb("from").rgb("to"))
        .category(ENGINE_COMPONENT_CATEGORIES.animation).build(),
};

export const TWEEN_SPRITE_OPACITY_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => withTweenTimingFields(componentSchema(TweenSpriteOpacity, "TweenSpriteOpacity").number("from", UNIT_INTERVAL).number("to", UNIT_INTERVAL))
        .category(ENGINE_COMPONENT_CATEGORIES.animation).build(),
};

export const TWEEN_POSITION_CURVE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => tweenCurveSchema(TweenPositionCurve, "TweenPositionCurve"),
};

export const TWEEN_SCALE_CURVE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => tweenCurveSchema(TweenScaleCurve, "TweenScaleCurve"),
};

export const TWEEN_ROTATION_CURVE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => tweenCurveSchema(TweenRotationCurve, "TweenRotationCurve"),
};

export const TWEEN_SPRITE_TINT_CURVE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => tweenCurveSchema(TweenSpriteTintCurve, "TweenSpriteTintCurve"),
};

export const TWEEN_SPRITE_OPACITY_CURVE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => tweenCurveSchema(TweenSpriteOpacityCurve, "TweenSpriteOpacityCurve"),
};

export const TWEEN_UI_OFFSET_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => withTweenTimingFields(componentSchema(TweenUiOffset, "TweenUiOffset").vec2("from").vec2("to"))
        .category(ENGINE_COMPONENT_CATEGORIES.animation).build(),
};

export const TWEEN_UI_IMAGE_OPACITY_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => withTweenTimingFields(componentSchema(TweenUiImageOpacity, "TweenUiImageOpacity").number("from", UNIT_INTERVAL).number("to", UNIT_INTERVAL))
        .category(ENGINE_COMPONENT_CATEGORIES.animation).build(),
};

export const TWEEN_UI_IMAGE_TINT_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => withTweenTimingFields(componentSchema(TweenUiImageTint, "TweenUiImageTint").rgb("from").rgb("to"))
        .category(ENGINE_COMPONENT_CATEGORIES.animation).build(),
};

export const TWEEN_UI_OFFSET_CURVE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => tweenCurveSchema(TweenUiOffsetCurve, "TweenUiOffsetCurve"),
};

export const TWEEN_UI_IMAGE_OPACITY_CURVE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => tweenCurveSchema(TweenUiImageOpacityCurve, "TweenUiImageOpacityCurve"),
};

export const TWEEN_UI_IMAGE_TINT_CURVE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => tweenCurveSchema(TweenUiImageTintCurve, "TweenUiImageTintCurve"),
};

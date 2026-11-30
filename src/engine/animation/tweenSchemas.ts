import {ENGINE_COMPONENT_CATEGORIES} from "../scene/componentCategories";
import {componentSchema} from "../scene/componentSchemaBuilder";
import type {FieldListBuilder, NumberFieldBuildOptions} from "../scene/componentSchemaBuilder";
import type {SchemaEntry} from "../scene/schemaEntries";
import {EASE_SCHEMA_MEMBERS} from "./easing";
import {loopModeSchemaMembers} from "./loopModeSchema";
import type {Tween} from "./tween";
import {TWEEN_END_SCHEMA_MEMBERS} from "./tweenEnd";
import {TweenPosition} from "./tweenPosition";
import {TweenRotation} from "./tweenRotation";
import {TweenScale} from "./tweenScale";

const NON_NEGATIVE: NumberFieldBuildOptions = {min: 0};

function withTweenTimingFields<B extends FieldListBuilder<Tween>>(builder: B): B {
    builder.boolean("fromCurrent").number("durationMs", NON_NEGATIVE).number("delayMs", NON_NEGATIVE)
        .enum("ease", EASE_SCHEMA_MEMBERS).enum("loop", loopModeSchemaMembers()).number("speed").enum("onComplete", TWEEN_END_SCHEMA_MEMBERS)
        .number("elapsedMs", NON_NEGATIVE).boolean("finished");
    return builder;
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

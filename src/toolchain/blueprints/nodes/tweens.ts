import {EASE_CURVE_ASSET_TYPE_NAME} from "../../../engine/animation/easeCurveAssetType";
import {DEFAULT_TWEEN_DURATION_MS} from "../../../engine/animation/tweenComponent";
import type {BlueprintValueType} from "../../../engine/blueprints/blueprintValues";
import type {BlueprintImport} from "../blueprintCatalog";
import {
    COMMAND_BUFFER_OF,
    QUATERNIONS,
    TWEEN_POSITION,
    TWEEN_ROTATION,
    TWEEN_SCALE,
    TWEEN_SPRITE_OPACITY,
    TWEEN_SPRITE_TINT,
    TWEEN_UI_OFFSET,
    VEC4,
} from "../blueprintEngineNames";
import {ALWAYS_A_SIDE_EFFECT, NO_SETTINGS} from "../blueprintNodeDefinition";
import type {StatementContext, StatementNodeDefinition} from "../blueprintNodeDefinition";
import {dataInput, EXEC_THEN, execInput, execOutput, optionalInput, PENDING_ENTITY} from "../blueprintPins";
import {packedColorText} from "./scriptCalls";

type TargetConversion = (context: StatementContext, to: string) => string;

interface TweenTarget {
    readonly name: string;
    readonly title: string;
    readonly tween: BlueprintImport;
    readonly toType: BlueprintValueType;
    readonly conversion?: TargetConversion;
}

const TWEENS_CATEGORY = "Tweens";
const ENTITY_PIN = "entity";
const TO_PIN = "to";
const DURATION_PIN = "duration";
const CURVE_PIN = "curve";
const ARGUMENT_SEPARATOR = ", ";
const ROTATION_TARGET_HINT = "ROTATION_TARGET";
const EULER_ORDER_HINT = "EULER_ORDER";
const EULER_ORDER_VALUE = JSON.stringify("ZYX");
const IN_DEGREES_HINT = "IN_DEGREES";
const IN_DEGREES_VALUE = "{deg: true}";

function eulerDegreesToRotation(context: StatementContext, to: string): string {
    const target = context.constant(ROTATION_TARGET_HINT, `${context.value(VEC4)}.alloc()`);
    const order = context.constant(EULER_ORDER_HINT, EULER_ORDER_VALUE), inDegrees = context.constant(IN_DEGREES_HINT, IN_DEGREES_VALUE);
    return `${context.value(QUATERNIONS)}.eulerToQuatInto(${target}, ${to}, ${order}, ${inDegrees})`;
}

function emitTweenStart(context: StatementContext, target: TweenTarget): void {
    const to = context.input(TO_PIN).text;
    const startArguments = [
        `${context.value(COMMAND_BUFFER_OF)}(${context.world})`,
        context.input(ENTITY_PIN).text,
        target.conversion === undefined ? to : target.conversion(context, to),
        context.input(DURATION_PIN).text,
    ];
    if (context.isGiven(CURVE_PIN)) startArguments.push(`{curve: ${context.input(CURVE_PIN).text}}`);
    context.line(`${context.value(target.tween)}.start(${startArguments.join(ARGUMENT_SEPARATOR)});`);
    context.exec(EXEC_THEN);
}

function tweenNode(target: TweenTarget): StatementNodeDefinition {
    return {
        type: `tween.${target.name}`,
        title: target.title,
        category: TWEENS_CATEGORY,
        kind: "statement",
        settings: NO_SETTINGS,
        sideEffect: ALWAYS_A_SIDE_EFFECT,
        pins: () => [
            execInput(),
            dataInput(ENTITY_PIN, PENDING_ENTITY),
            dataInput(TO_PIN, target.toType),
            dataInput(DURATION_PIN, "number", DEFAULT_TWEEN_DURATION_MS),
            optionalInput(CURVE_PIN, EASE_CURVE_ASSET_TYPE_NAME),
            execOutput(),
        ],
        emit: context => emitTweenStart(context, target),
    };
}

export const TWEEN_POSITION_NODE = tweenNode({name: "position", title: "Tween Position", tween: TWEEN_POSITION, toType: "vec3"});
export const TWEEN_ROTATION_NODE = tweenNode({name: "rotation", title: "Tween Rotation", tween: TWEEN_ROTATION, toType: "vec3", conversion: eulerDegreesToRotation});
export const TWEEN_SCALE_NODE = tweenNode({name: "scale", title: "Tween Scale", tween: TWEEN_SCALE, toType: "vec3"});
export const TWEEN_SPRITE_TINT_NODE = tweenNode({name: "spriteTint", title: "Tween Sprite Tint", tween: TWEEN_SPRITE_TINT, toType: "integer", conversion: packedColorText});
export const TWEEN_SPRITE_OPACITY_NODE = tweenNode({name: "spriteOpacity", title: "Tween Sprite Opacity", tween: TWEEN_SPRITE_OPACITY, toType: "number"});
export const TWEEN_UI_OFFSET_NODE = tweenNode({name: "uiOffset", title: "Tween UI Offset", tween: TWEEN_UI_OFFSET, toType: "vec2"});

export const TWEEN_NODES: readonly StatementNodeDefinition[] = [
    TWEEN_POSITION_NODE,
    TWEEN_ROTATION_NODE,
    TWEEN_SCALE_NODE,
    TWEEN_SPRITE_TINT_NODE,
    TWEEN_SPRITE_OPACITY_NODE,
    TWEEN_UI_OFFSET_NODE,
];

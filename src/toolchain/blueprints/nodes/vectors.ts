import {GENERATED_INDENT} from "../../generate/generatedModule";
import {DISTANCE_BETWEEN, VEC, VEC2, VEC3} from "../blueprintEngineNames";
import {vectorText} from "../blueprintModule";
import {dataInput, dataOutput} from "../blueprintPins";
import {atomic, NO_SETTINGS} from "../blueprintNodeDefinition";
import type {ExpressionContext, ExpressionNodeDefinition} from "../blueprintNodeDefinition";

type Axis = "x" | "y" | "z";

const VECTORS_CATEGORY = "Vectors";
const VALUE_PIN = "value";
const FROM_PIN = "a";
const TO_PIN = "b";
const DISTANCE_PIN = "distance";
const ORIGIN: readonly number[] = [0, 0, 0];
const NO_AMOUNT = 0;
const VEC2_AXES: readonly Axis[] = ["x", "y"];
const VEC3_AXES: readonly Axis[] = ["x", "y", "z"];
const ARGUMENT_SEPARATOR = ", ";
const MADE_VEC2_HINT = "MADE_VEC2";
const MADE_VEC3_HINT = "MADE_VEC3";
const MAKE_VEC2_FUNCTION_HINT = "makeVec2";
const AXIS_READERS: Readonly<Record<Axis, string>> = {x: "x", y: "y", z: "z"};
const AXIS_WRITERS: Readonly<Record<Axis, string>> = {x: "setX", y: "setY", z: "setZ"};

function axisInputs(context: ExpressionContext, axes: readonly Axis[]): string {
    return axes.map(axis => context.input(axis).text).join(ARGUMENT_SEPARATOR);
}

function makeVec2Function(context: ExpressionContext): string {
    return context.moduleFunction(MAKE_VEC2_FUNCTION_HINT, name => {
        const vec = context.value(VEC), vec2 = context.value(VEC2);
        return [
            `function ${name}(out: ${vec2}, ${VEC2_AXES.map(axis => `${axis}: number`).join(ARGUMENT_SEPARATOR)}): ${vec2} {`,
            ...VEC2_AXES.map(axis => `${GENERATED_INDENT}${vec}.${AXIS_WRITERS[axis]}(out, ${axis});`),
            `${GENERATED_INDENT}return out;`,
            "}",
        ];
    });
}

export const MAKE_VEC2_NODE: ExpressionNodeDefinition = {
    type: "vec2.make",
    title: "Make Vec2",
    category: VECTORS_CATEGORY,
    kind: "expression",
    settings: NO_SETTINGS,
    pins: () => [...VEC2_AXES.map(axis => dataInput(axis, "number", NO_AMOUNT)), dataOutput(VALUE_PIN, "vec2")],
    emit: context => {
        const made = context.scratch(MADE_VEC2_HINT, vectorText(context.value(VEC2), []));
        return atomic(`${makeVec2Function(context)}(${made}, ${axisInputs(context, VEC2_AXES)})`);
    },
};

export const MAKE_VEC3_NODE: ExpressionNodeDefinition = {
    type: "vec3.make",
    title: "Make Vec3",
    category: VECTORS_CATEGORY,
    kind: "expression",
    settings: NO_SETTINGS,
    pins: () => [...VEC3_AXES.map(axis => dataInput(axis, "number", NO_AMOUNT)), dataOutput(VALUE_PIN, "vec3")],
    emit: context => {
        const made = context.scratch(MADE_VEC3_HINT, vectorText(context.value(VEC3), []));
        return atomic(`${context.value(VEC)}.set3(${made}, ${axisInputs(context, VEC3_AXES)})`);
    },
};

function breakNode(type: string, title: string, vectorType: "vec2" | "vec3", axes: readonly Axis[]): ExpressionNodeDefinition {
    return {
        type,
        title,
        category: VECTORS_CATEGORY,
        kind: "expression",
        settings: NO_SETTINGS,
        pins: () => [dataInput(VALUE_PIN, vectorType), ...axes.map(axis => dataOutput(axis, "number"))],
        emit: context => {
            const axis = axes.find(each => each === context.output);
            if (axis === undefined) throw new Error(`${type} has no output named ${context.output}`);
            return atomic(`${context.value(VEC)}.${AXIS_READERS[axis]}(${context.input(VALUE_PIN).text})`);
        },
    };
}

export const BREAK_VEC2_NODE = breakNode("vec2.break", "Break Vec2", "vec2", VEC2_AXES);
export const BREAK_VEC3_NODE = breakNode("vec3.break", "Break Vec3", "vec3", VEC3_AXES);

export const DISTANCE_NODE: ExpressionNodeDefinition = {
    type: "vec3.distance",
    title: "Distance",
    category: VECTORS_CATEGORY,
    kind: "expression",
    settings: NO_SETTINGS,
    pins: () => [dataInput(FROM_PIN, "vec3", ORIGIN), dataInput(TO_PIN, "vec3", ORIGIN), dataOutput(DISTANCE_PIN, "number")],
    emit: context => atomic(`${context.value(DISTANCE_BETWEEN)}(${context.input(FROM_PIN).text}${ARGUMENT_SEPARATOR}${context.input(TO_PIN).text})`),
};

export const VECTOR_NODES: readonly ExpressionNodeDefinition[] = [MAKE_VEC2_NODE, MAKE_VEC3_NODE, BREAK_VEC2_NODE, BREAK_VEC3_NODE, DISTANCE_NODE];

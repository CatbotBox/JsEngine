import {GENERATED_INDENT} from "../../generate/generatedModule";
import {ACTION_AXIS, ACTION_STEP_WITHOUT_KEY_DOWN, INPUT_ACTION_TYPE, INPUT_RESOURCE, WORLD_TYPE} from "../blueprintEngineNames";
import {atomic} from "../blueprintNodeDefinition";
import {dataOutput, execOutput} from "../blueprintPins";
import type {EventContext, EventNodeDefinition, ExpressionNodeDefinition} from "../blueprintNodeDefinition";

type ActionTransition = "actionPressed" | "actionReleased" | "actionHeld";

const INPUT_CATEGORY = "Input";
const ACTION_SETTING = "action";
const POSITIVE_SETTING = "positive";
const NEGATIVE_SETTING = "negative";
const AXIS_PIN = "axis";
const AXIS_SUFFIX = "Axis";
const ACTION_AXIS_DESCRIPTION = "Reads the keys, gamepad and touch controls of this computer. Action Input Axis reads the input of an entity's player instead, also over the network, and is the one for predicted graphs.";
const ACTION_SETTINGS: readonly string[] = [ACTION_SETTING];
export const NO_STEPS_CONSTANT = "NO_STEPS";
export const NO_STEPS_VALUE = "0";
const KEY_DOWN_EVENT = "keyDown";

function actionStepsFunction(context: EventContext): string {
    return context.moduleFunction("actionSteps", name => {
        const world = context.type(WORLD_TYPE);
        const input = context.type(INPUT_RESOURCE);
        const action = context.type(INPUT_ACTION_TYPE);
        const stepWithoutKeyDown = context.value(ACTION_STEP_WITHOUT_KEY_DOWN);
        const none = context.constant(NO_STEPS_CONSTANT, NO_STEPS_VALUE);
        return [
            `function ${name}(world: ${world}, input: ${input}, action: ${action}): number {`,
            `${GENERATED_INDENT}let steps = ${none};`,
            `${GENERATED_INDENT}for (const event of input.events) {`,
            `${GENERATED_INDENT}${GENERATED_INDENT}if (event.type === ${JSON.stringify(KEY_DOWN_EVENT)} && input.isActionEvent(event, action)) steps++;`,
            `${GENERATED_INDENT}}`,
            `${GENERATED_INDENT}if (${stepWithoutKeyDown}(world, action)) steps++;`,
            `${GENERATED_INDENT}return steps;`,
            "}",
        ];
    });
}

function transitionNode(transition: ActionTransition, title: string, stateSuffix: string): EventNodeDefinition {
    return {
        type: `input.${transition}`,
        title,
        category: INPUT_CATEGORY,
        kind: "event",
        pass: "update",
        settings: ACTION_SETTINGS,
        frameOnly: "keys",
        pins: setup => setup.action(ACTION_SETTING) === undefined ? undefined : [execOutput()],
        emit: context => {
            const action = context.settings.action(ACTION_SETTING);
            const initializer = `${context.input()}.${transition}(${context.actionReference(action)})`;
            return {kind: "flag", state: context.frameState(`${action}${stateSuffix}`, "flag", initializer)};
        },
    };
}

export const ACTION_PRESSED_NODE = transitionNode("actionPressed", "Action Pressed", "Pressed");
export const ACTION_RELEASED_NODE = transitionNode("actionReleased", "Action Released", "Released");
export const ACTION_HELD_NODE = transitionNode("actionHeld", "Action Held", "Held");

export const ACTION_STEP_NODE: EventNodeDefinition = {
    type: "input.actionStep",
    title: "Action Step",
    category: INPUT_CATEGORY,
    kind: "event",
    pass: "update",
    settings: ACTION_SETTINGS,
    frameOnly: "keys",
    pins: setup => setup.action(ACTION_SETTING) === undefined ? undefined : [execOutput()],
    emit: context => {
        const action = context.settings.action(ACTION_SETTING);
        const steps = actionStepsFunction(context);
        const initializer = `${steps}(${context.world}, ${context.input()}, ${context.actionReference(action)})`;
        return {kind: "count", state: context.frameState(`${action}Steps`, "count", initializer)};
    },
};

export const ACTION_AXIS_NODE: ExpressionNodeDefinition = {
    type: "input.actionAxis",
    title: "Action Axis",
    category: INPUT_CATEGORY,
    description: ACTION_AXIS_DESCRIPTION,
    kind: "expression",
    settings: [POSITIVE_SETTING, NEGATIVE_SETTING],
    frameOnly: "keys",
    pins: setup => {
        const positive = setup.action(POSITIVE_SETTING);
        setup.action(NEGATIVE_SETTING);
        return positive === undefined ? undefined : [dataOutput(AXIS_PIN, "number")];
    },
    emit: context => {
        const positive = context.settings.action(POSITIVE_SETTING), negative = context.settings.action(NEGATIVE_SETTING);
        const input = `${context.world}.resources.get(${context.value(INPUT_RESOURCE)})`;
        const axis = `${context.value(ACTION_AXIS)}(${input}, ${context.actionReference(positive)}, ${context.actionReference(negative)})`;
        return atomic(context.perTick(`${positive}${AXIS_SUFFIX}`, "number", axis));
    },
};

export const INPUT_NODES: readonly (EventNodeDefinition | ExpressionNodeDefinition)[] = [ACTION_PRESSED_NODE, ACTION_RELEASED_NODE, ACTION_HELD_NODE, ACTION_STEP_NODE, ACTION_AXIS_NODE];

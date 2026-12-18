import {GENERATED_INDENT} from "../../generate/generatedModule";
import {ACTION_STEP_WITHOUT_KEY_DOWN, INPUT_ACTION_TYPE, INPUT_RESOURCE, WORLD_TYPE} from "../blueprintEngineNames";
import {execOutput} from "../blueprintPins";
import type {EventContext, EventNodeDefinition} from "../blueprintNodeDefinition";

type ActionTransition = "actionPressed" | "actionReleased" | "actionHeld";

const INPUT_CATEGORY = "Input";
const ACTION_SETTING = "action";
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
        localInput: "keys",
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
    localInput: "keys",
    pins: setup => setup.action(ACTION_SETTING) === undefined ? undefined : [execOutput()],
    emit: context => {
        const action = context.settings.action(ACTION_SETTING);
        const steps = actionStepsFunction(context);
        const initializer = `${steps}(${context.world}, ${context.input()}, ${context.actionReference(action)})`;
        return {kind: "count", state: context.frameState(`${action}Steps`, "count", initializer)};
    },
};

export const INPUT_NODES: readonly EventNodeDefinition[] = [ACTION_PRESSED_NODE, ACTION_RELEASED_NODE, ACTION_HELD_NODE, ACTION_STEP_NODE];

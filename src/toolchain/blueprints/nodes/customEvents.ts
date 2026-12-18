import {FIRST_CALL_HINT, FIRST_CALL_VALUE} from "../blueprintCallQueue";
import {CUSTOM_EVENT_NODE_TYPE, ENTITY_PARAMETER, EVENT_SETTING, PARAMETERS_SETTING, RAISE_EVENT_NODE_TYPE, raiseMethodName} from "../blueprintInteropNames";
import {propertyAccess} from "../blueprintNames";
import {atomic} from "../blueprintNodeDefinition";
import type {EventNodeDefinition, SideEffect, StatementNodeDefinition} from "../blueprintNodeDefinition";
import {dataInput, dataOutput, EXEC_THEN, execInput, execOutput} from "../blueprintPins";

const EVENTS_CATEGORY = "Events";
const CALL_HINT = "call";
const NO_CALLS_HINT = "NO_CALLS";
const NO_CALLS_VALUE = "0";
const ARGUMENT_SEPARATOR = ", ";
const RAISED_UNLESS_RECEIVER_PREDICTED: SideEffect = {receiverOf: settings => settings.raisedEvent(EVENT_SETTING).owner};

export const CUSTOM_EVENT_NODE: EventNodeDefinition = {
    type: CUSTOM_EVENT_NODE_TYPE,
    title: "Custom Event",
    category: EVENTS_CATEGORY,
    kind: "event",
    pass: "update",
    settings: [EVENT_SETTING, PARAMETERS_SETTING],
    pins: setup => {
        const event = setup.customEvent(EVENT_SETTING, PARAMETERS_SETTING);
        return event === undefined ? undefined : [execOutput(), ...event.parameters.map(parameter => dataOutput(parameter.name, parameter.type))];
    },
    emit: context => {
        const event = context.settings.customEvent(EVENT_SETTING);
        const calls = context.customEventCalls(event);
        const none = context.constant(NO_CALLS_HINT, NO_CALLS_VALUE), first = context.constant(FIRST_CALL_HINT, FIRST_CALL_VALUE);
        const call = context.local(CALL_HINT);
        return {
            kind: "each",
            idle: `${calls}.length === ${none}`,
            head: `for (let ${call} = ${first}; ${call} < ${calls}.length; ${call}++) {`,
            skip: `${calls}[${call}].${ENTITY_PARAMETER} !== ${context.rowEntity()}`,
            gives: event.parameters.map(parameter => ({pin: parameter.name, expression: atomic(propertyAccess(`${calls}[${call}]`, parameter.name))})),
        };
    },
};

export const RAISE_EVENT_NODE: StatementNodeDefinition = {
    type: RAISE_EVENT_NODE_TYPE,
    title: "Raise",
    category: EVENTS_CATEGORY,
    kind: "statement",
    settings: [EVENT_SETTING],
    sideEffect: RAISED_UNLESS_RECEIVER_PREDICTED,
    pins: setup => {
        const raised = setup.raisedEvent(EVENT_SETTING);
        if (raised === undefined) return undefined;
        return [execInput(), dataInput(ENTITY_PARAMETER, "entity"), ...raised.event.parameters.map(parameter => dataInput(parameter.name, parameter.type)), execOutput()];
    },
    emit: context => {
        const {owner, event} = context.settings.raisedEvent(EVENT_SETTING);
        const values = [context.world, context.input(ENTITY_PARAMETER).text, ...event.parameters.map(parameter => context.input(parameter.name).text)];
        context.line(`${context.componentClass(owner)}.${raiseMethodName(event.name)}(${values.join(ARGUMENT_SEPARATOR)});`);
        context.exec(EXEC_THEN);
    },
};

export const CUSTOM_EVENT_NODES: readonly (EventNodeDefinition | StatementNodeDefinition)[] = [CUSTOM_EVENT_NODE, RAISE_EVENT_NODE];

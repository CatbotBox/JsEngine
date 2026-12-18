import {execOutput} from "../blueprintPins";
import {NO_SETTINGS} from "../blueprintNodeDefinition";
import type {EventNodeDefinition, EventTrigger} from "../blueprintNodeDefinition";

const EVENTS_CATEGORY = "Events";
const ALWAYS: EventTrigger = {kind: "always"};

export const TICK_NODE: EventNodeDefinition = {
    type: "event.tick",
    title: "Tick",
    category: EVENTS_CATEGORY,
    kind: "event",
    pass: "update",
    settings: NO_SETTINGS,
    pins: () => [execOutput()],
    emit: () => ALWAYS,
};

export const BEGIN_NODE: EventNodeDefinition = {
    type: "event.begin",
    title: "Begin",
    category: EVENTS_CATEGORY,
    kind: "event",
    pass: "begin",
    settings: NO_SETTINGS,
    pins: () => [execOutput()],
    emit: () => ALWAYS,
};

export const EVENT_NODES: readonly EventNodeDefinition[] = [TICK_NODE, BEGIN_NODE];

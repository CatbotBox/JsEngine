import type {UiEventType} from "../../../engine/ui/input/uiEvents";
import {UI_EVENT_TYPE, UI_EVENTS} from "../blueprintEngineNames";
import {NO_SETTINGS} from "../blueprintNodeDefinition";
import type {EventNodeDefinition} from "../blueprintNodeDefinition";
import {execOutput} from "../blueprintPins";

const UI_CATEGORY = "UI";
const EVENT_HINT = "uiEvent";
const NO_UI_EVENTS_HINT = "NO_UI_EVENTS";
const NO_UI_EVENTS_VALUE = "0";
const UI_EVENT_TITLES: Readonly<Record<UiEventType, string>> = {
    pointerEnter: "UI Pointer Enter",
    pointerLeave: "UI Pointer Leave",
    press: "UI Press",
    release: "UI Release",
    click: "UI Click",
    doubleClick: "UI Double Click",
    contextMenu: "UI Context Menu",
    drag: "UI Drag",
    wheel: "UI Wheel",
    focus: "UI Focus",
    blur: "UI Blur",
    keyDown: "UI Key Down",
    shortcut: "UI Shortcut",
    change: "UI Change",
    step: "UI Step",
    submit: "UI Submit",
    cancel: "UI Cancel",
    activate: "UI Activate",
    choose: "UI Choose",
    dragStart: "UI Drag Start",
    dragOver: "UI Drag Over",
    drop: "UI Drop",
    dragCancel: "UI Drag Cancel",
    move: "UI Move",
    close: "UI Close",
};

function uiEventNode(eventType: UiEventType, title: string): EventNodeDefinition {
    return {
        type: `ui.${eventType}`,
        title,
        category: UI_CATEGORY,
        kind: "event",
        pass: "update",
        settings: NO_SETTINGS,
        frameOnly: "ui",
        pins: () => [execOutput()],
        emit: context => {
            const events = context.frameValue(`${eventType}Events`, `readonly ${context.type(UI_EVENT_TYPE)}[]`, `${context.world}.resources.getOrCreate(${context.value(UI_EVENTS)}).of(${JSON.stringify(eventType)})`);
            const none = context.constant(NO_UI_EVENTS_HINT, NO_UI_EVENTS_VALUE);
            const event = context.local(EVENT_HINT);
            return {
                kind: "each",
                idle: `${events}.length === ${none}`,
                head: `for (const ${event} of ${events}) {`,
                skip: `${event}.target !== ${context.rowEntity()}`,
                gives: [],
            };
        },
    };
}

export const UI_EVENT_NODES: readonly EventNodeDefinition[] = (Object.keys(UI_EVENT_TITLES) as UiEventType[]).map(eventType => uiEventNode(eventType, UI_EVENT_TITLES[eventType]));

import type {InputEvent} from "../../engine/input/inputEvent";
import type {ProjectScreenUnit} from "./projectWorldFrames";

export interface InputEventsMessage {
    readonly type: typeof INPUT_EVENTS_MESSAGE_TYPE;
    readonly events: readonly InputEvent[];
}

export interface ScreenUnitFields {
    readonly type?: unknown;
    readonly pixelsPerScreenUnitX?: unknown;
    readonly pixelsPerScreenUnitY?: unknown;
}

const INPUT_EVENTS_MESSAGE_TYPE = "inputEvents";
const SCREEN_UNIT_MESSAGE_TYPE = "screenUnit";

function isPositiveScale(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export function screenUnitOfFields(fields: ScreenUnitFields): ProjectScreenUnit | undefined {
    const x = fields.pixelsPerScreenUnitX, y = fields.pixelsPerScreenUnitY;
    return isPositiveScale(x) && isPositiveScale(y) ? {x, y} : undefined;
}

export function screenUnitMessageOf(data: unknown): ProjectScreenUnit | undefined {
    if (typeof data !== "object" || data === null) return undefined;
    const fields = data as ScreenUnitFields;
    return fields.type === SCREEN_UNIT_MESSAGE_TYPE ? screenUnitOfFields(fields) : undefined;
}

export function inputEventsMessage(events: readonly InputEvent[]): InputEventsMessage {
    return {type: INPUT_EVENTS_MESSAGE_TYPE, events};
}

import type {InputEvent} from "@jsengine/engine/input";

export function endsWithPointerUp(events: readonly InputEvent[]): boolean {
    return events.findLast(({type}) => type === "pointerDown" || type === "pointerUp")?.type === "pointerUp";
}

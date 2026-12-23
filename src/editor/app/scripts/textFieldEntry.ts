import type {Entity} from "@jsengine/engine/core";
import type {UiEvents} from "@jsengine/engine/ui";

export function enteredWithKey(events: UiEvents, field: Entity): boolean {
    return events.submitted(field) && !events.of("blur").some(blur => blur.target === field);
}

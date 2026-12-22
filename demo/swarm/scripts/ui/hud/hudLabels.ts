import type {Entity, World} from "@jsengine/engine/core";
import type {TextColor} from "@jsengine/engine/rendering";
import {UiButton, UiText} from "@jsengine/engine/ui";

export function showLabelText(world: World, entity: Entity, text: string): void {
    const label = world.entityManager.getComponent<UiText>(entity, UiText);
    if (label !== undefined && label.text !== text) label.text = text;
}

export function paintLabel(world: World, entity: Entity, color: TextColor): void {
    const label = world.entityManager.getComponent<UiText>(entity, UiText);
    if (label !== undefined && label.foreground !== color) label.foreground = color;
}

export function paintButtonLabel(world: World, entity: Entity, color: TextColor): void {
    const button = world.entityManager.getComponent<UiButton>(entity, UiButton);
    if (button !== undefined && button.foreground !== color) button.foreground = color;
}

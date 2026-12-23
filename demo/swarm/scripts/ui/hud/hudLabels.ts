import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import type {TextColor} from "@jsengine/engine/rendering";
import {UiButton, UiText} from "@jsengine/engine/ui";

const NO_TEXT = "";
const LINE_SEPARATOR = "\n";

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

export function showNode(world: World, entity: Entity, shown: boolean): void {
    const entities = world.entityManager;
    if (entity !== NULL_ENTITY && entities.isEnabled(entity) !== shown) entities.setEnabledState(entity, shown);
}

export function showOptionalLines(world: World, entity: Entity, lines: readonly string[]): void {
    const text = lines.join(LINE_SEPARATOR);
    showLabelText(world, entity, text);
    showNode(world, entity, text !== NO_TEXT);
}

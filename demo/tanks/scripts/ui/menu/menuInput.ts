import type {Entity, World} from "@jsengine/engine/core";
import {Key, PointerButton} from "@jsengine/engine/input";
import type {Input, InputEvent} from "@jsengine/engine/input";
import {UiEvents, UiInteractable, UiState} from "@jsengine/engine/ui";

function isLeftPress(event: InputEvent): boolean {
    return event.type === "pointerDown" && event.button === PointerButton.Left;
}

function isTabPress(event: InputEvent): boolean {
    return event.type === "keyDown" && event.key === Key.Tab;
}

export function isHovered(world: World, entity: Entity): boolean {
    return world.entityManager.getComponent<UiState>(entity, UiState)?.hovered === true;
}

export function isDisabled(world: World, entity: Entity): boolean {
    return world.entityManager.getComponent<UiInteractable>(entity, UiInteractable)?.disabled === true;
}

export function pressesDisabledButton(world: World, input: Input, buttons: Iterable<Entity>): boolean {
    if (!input.events.some(isLeftPress)) return false;
    for (const button of buttons) {
        if (isDisabled(world, button) && isHovered(world, button)) return true;
    }
    return false;
}

export function tabMovedFocus(world: World, input: Input): boolean {
    const focusEvents = world.resources.tryGet(UiEvents)?.of("focus");
    return focusEvents !== undefined && focusEvents.length > 0 && input.events.some(isTabPress);
}

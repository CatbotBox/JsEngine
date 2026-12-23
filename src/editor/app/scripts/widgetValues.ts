import type {Entity, World} from "@jsengine/engine/core";
import {NO_DROPDOWN_SELECTION, UiDropdown, UiNumberField, UiTextField, UiToggle} from "@jsengine/engine/ui";

const NO_TEXT = "";
const NO_NUMBER = 0;

export function textIn(world: World, field: Entity): string {
    return world.entityManager.getComponent<UiTextField>(field, UiTextField)?.text ?? NO_TEXT;
}

export function numberIn(world: World, field: Entity): number {
    return world.entityManager.getComponent<UiNumberField>(field, UiNumberField)?.value ?? NO_NUMBER;
}

export function selectedIn(world: World, dropdown: Entity): number {
    return world.entityManager.getComponent<UiDropdown>(dropdown, UiDropdown)?.selected ?? NO_DROPDOWN_SELECTION;
}

export function toggledIn(world: World, toggle: Entity): boolean {
    return world.entityManager.getComponent<UiToggle>(toggle, UiToggle)?.on === true;
}

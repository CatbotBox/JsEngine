import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {actionStepWithoutKeyDown, Key, NO_MODIFIERS} from "@jsengine/engine/input";
import type {Input, Modifiers} from "@jsengine/engine/input";
import {popupContaining, UiDropdown, UiEvents, UiFocus, UiInteractable, UiKeyHandlers, UiNumberField, UiSlider, UiToggle} from "@jsengine/engine/ui";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {enabledMenuActionOf, padConfirms} from "../menuButtons";
import {SwarmSettingButton, SwarmSettingValue} from "./settingsComponents";

const NOT_REPEATED = false;
const ALT: Modifiers = {...NO_MODIFIERS, alt: true};
const NO_POSITION = 0;

function focusedEntity(world: World): Entity {
    return world.resources.getOrCreate(UiFocus).focused;
}

function pressWidgetKey(world: World, key: Key, modifiers: Modifiers = NO_MODIFIERS): void {
    const handlers = world.resources.tryGet(UiKeyHandlers), focused = focusedEntity(world);
    const event = {type: "keyDown", key, repeat: NOT_REPEATED, ...modifiers} as const;
    if (handlers?.keyDown(event, focused, world) !== true) handlers?.keyDownAfterTextField(event, focused, world);
}

function flipToggle(world: World, entity: Entity, toggle: UiToggle): void {
    toggle.on = !toggle.on;
    world.resources.getOrCreate(UiEvents).emit("change", entity, entity, NO_POSITION, NO_POSITION);
}

export function isSettingButton(world: World, entity: Entity): boolean {
    return enabledMenuActionOf(world, entity, SwarmSettingButton) !== undefined;
}

export function isSettingValue(world: World, entity: Entity): boolean {
    const entityManager = world.entityManager;
    if (entity === NULL_ENTITY || !entityManager.exists(entity) || !entityManager.hasComponent(entity, SwarmSettingValue)) return false;
    return entityManager.getComponent<UiInteractable>(entity, UiInteractable)?.disabled !== true;
}

export function isSettingsEntry(world: World, entity: Entity): boolean {
    return isSettingValue(world, entity) || isSettingButton(world, entity);
}

export function choiceListOpen(world: World): boolean {
    return popupContaining(world, focusedEntity(world)) !== NULL_ENTITY;
}

export function followChoiceList(world: World, input: Input, actions: ProjectInputActions): void {
    if (padConfirms(input, actions)) pressWidgetKey(world, Key.Enter);
    else if (input.actionPressed(actions.closeSettings) || input.actionPressed(actions.openSettings)) pressWidgetKey(world, Key.Escape);
    else if (actionStepWithoutKeyDown(world, actions.navigateDown)) pressWidgetKey(world, Key.Down);
    else if (actionStepWithoutKeyDown(world, actions.navigateUp)) pressWidgetKey(world, Key.Up);
}

export function changeFocusedValue(world: World, input: Input, actions: ProjectInputActions): void {
    const focused = focusedEntity(world), entityManager = world.entityManager;
    if (!isSettingValue(world, focused)) return;
    const confirmed = padConfirms(input, actions);
    const raised = actionStepWithoutKeyDown(world, actions.navigateRight), lowered = actionStepWithoutKeyDown(world, actions.navigateLeft);
    if (!confirmed && !raised && !lowered) return;
    const toggle = entityManager.getComponent<UiToggle>(focused, UiToggle);
    if (toggle !== undefined) flipToggle(world, focused, toggle);
    else if (entityManager.hasComponent(focused, UiDropdown)) {
        if (confirmed) pressWidgetKey(world, Key.Down, ALT);
        else pressWidgetKey(world, raised ? Key.Down : Key.Up);
    } else if (!confirmed && (entityManager.hasComponent(focused, UiSlider) || entityManager.hasComponent(focused, UiNumberField))) {
        pressWidgetKey(world, raised ? Key.Up : Key.Down);
    }
}

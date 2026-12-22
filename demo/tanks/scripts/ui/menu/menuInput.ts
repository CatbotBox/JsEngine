import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {Key, PointerButton, PointerKind} from "@jsengine/engine/input";
import type {Input, InputAction, InputEvent} from "@jsengine/engine/input";
import {UiEvents, UiFocus, UiInteractable, UiState, UiTextField} from "@jsengine/engine/ui";

const NO_POSITION = Number.NaN;

function isPointerMove(event: InputEvent): boolean {
    return event.type === "pointerMove" && event.pointerKind !== PointerKind.Touch;
}

function isPointerPressOrRelease(event: InputEvent): boolean {
    return event.type === "pointerDown" || event.type === "pointerUp";
}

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

export class PointerMoves {
    private _x = NO_POSITION;
    private _y = NO_POSITION;

    public follow(input: Input): boolean {
        const moved = input.pointerX !== this._x || input.pointerY !== this._y;
        this._x = input.pointerX;
        this._y = input.pointerY;
        return moved && input.events.some(isPointerMove) && !input.events.some(isPointerPressOrRelease) && !input.holdsKeyOrButton;
    }
}

export function editsText(world: World): boolean {
    const focused = world.resources.getOrCreate(UiFocus).focused, entityManager = world.entityManager;
    return entityManager.exists(focused) && entityManager.hasComponent(focused, UiTextField);
}

export function claimedActionPressed(input: Input, action: InputAction): boolean {
    return input.actionPressed(action) || input.events.some(event => event.type === "keyDown" && !event.repeat && input.isActionEvent(event, action));
}

export function takesFocus(world: World, buttonOrNull: Entity): boolean {
    const focus = world.resources.getOrCreate(UiFocus);
    if (buttonOrNull === NULL_ENTITY) return false;
    const moves = focus.focused !== buttonOrNull;
    focus.focus(buttonOrNull);
    return moves;
}

export function hoveredButtonOf(world: World, buttons: Iterable<Entity>): Entity {
    for (const button of buttons) {
        if (isHovered(world, button) && !isDisabled(world, button)) return button;
    }
    return NULL_ENTITY;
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

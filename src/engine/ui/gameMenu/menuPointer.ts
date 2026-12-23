import type {Entity, World} from "../../core";
import type {Input} from "../../input/input";
import {PointerKind} from "../../input/inputEvent";
import type {InputEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {UiEvents} from "../input/uiEvents";
import {UiInteractable} from "../input/uiInteractable";
import {UiState} from "../node/uiState";

const UNPLACED = Number.NaN;

function isMouseMove(event: InputEvent): boolean {
    return event.type === "pointerMove" && event.pointerKind !== PointerKind.Touch;
}

function isPressOrRelease(event: InputEvent): boolean {
    return event.type === "pointerDown" || event.type === "pointerUp";
}

function isLeftPress(event: InputEvent): boolean {
    return event.type === "pointerDown" && event.button === PointerButton.Left;
}

function isTabPress(event: InputEvent): boolean {
    return event.type === "keyDown" && event.key === Key.Tab;
}

export function isUiHovered(world: World, entity: Entity): boolean {
    return world.entityManager.getComponent<UiState>(entity, UiState)?.hovered === true;
}

export function isUiDisabled(world: World, entity: Entity): boolean {
    return world.entityManager.getComponent<UiInteractable>(entity, UiInteractable)?.disabled === true;
}

export function pressesDisabledNode(world: World, input: Input, entities: readonly Entity[]): boolean {
    return input.events.some(isLeftPress) && entities.some(entity => isUiDisabled(world, entity) && isUiHovered(world, entity));
}

export function tabMovedFocus(world: World, input: Input): boolean {
    const focusChanges = world.resources.tryGet(UiEvents)?.of("focus").length ?? 0;
    return focusChanges > 0 && input.events.some(isTabPress);
}

export class MenuPointer {
    private _x = UNPLACED;
    private _y = UNPLACED;

    public movedFreely(input: Input): boolean {
        const moved = input.pointerX !== this._x || input.pointerY !== this._y;
        this._x = input.pointerX;
        this._y = input.pointerY;
        return moved && input.events.some(isMouseMove) && !input.events.some(isPressOrRelease) && !input.holdsKeyOrButton;
    }
}

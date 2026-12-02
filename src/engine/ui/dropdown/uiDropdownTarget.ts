import {NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import {parentEntityOf} from "../../scene/sceneHierarchy";
import {UiDropdown} from "./uiDropdown";
import {NO_DROPDOWN_SELECTION} from "./uiDropdownSelection";
import {UiDropdownState} from "./uiDropdownState";
import {UiPopup} from "../popup/uiPopup";

const NOT_LISTED = -1;

export class UiDropdownOptionTarget {
    public dropdown: Entity = NULL_ENTITY;
    public index = NO_DROPDOWN_SELECTION;
}

export function listOwnerOf(world: World, popupEntity: Entity): Entity {
    const entityManager = world.entityManager;
    const popup = entityManager.getComponent<UiPopup>(popupEntity, UiPopup);
    if (popup === undefined) return NULL_ENTITY;
    const state = entityManager.getComponent<UiDropdownState>(popup.anchor, UiDropdownState);
    return state !== undefined && state.popup === popupEntity ? popup.anchor : NULL_ENTITY;
}

export function dropdownOf(world: World, focused: Entity): Entity {
    const entityManager = world.entityManager;
    if (focused === NULL_ENTITY || !entityManager.exists(focused)) return NULL_ENTITY;
    return entityManager.hasComponent(focused, UiDropdown) ? focused : listOwnerOf(world, focused);
}

export function optionTargetOf(world: World, row: Entity, target: UiDropdownOptionTarget): UiDropdownOptionTarget {
    target.dropdown = NULL_ENTITY;
    target.index = NO_DROPDOWN_SELECTION;
    const entityManager = world.entityManager;
    const list = parentEntityOf(world, row);
    const popup = list === undefined ? undefined : entityManager.getComponent<UiPopup>(list, UiPopup);
    if (list === undefined || popup === undefined || popup.closing) return target;
    const owner = listOwnerOf(world, list);
    if (owner === NULL_ENTITY) return target;
    const index = entityManager.getComponent<UiDropdownState>(owner, UiDropdownState)!.optionRows.indexOf(row);
    if (index === NOT_LISTED) return target;
    target.dropdown = owner;
    target.index = index;
    return target;
}

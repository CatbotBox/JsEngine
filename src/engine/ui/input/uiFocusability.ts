import type {Entity, EntityManager} from "../../core";
import {TREE_ORDER_TAB_INDEX, UiFocusable} from "./uiFocusable";
import {UiTextField} from "../textField/uiTextField";

export interface UiFocusSettings {
    readonly tabIndex: number;
    readonly focusOnClick: boolean;
}

export const TEXT_FIELD_FOCUS: UiFocusSettings = {tabIndex: TREE_ORDER_TAB_INDEX, focusOnClick: true};

export function focusSettingsOf(entityManager: EntityManager, entity: Entity): UiFocusSettings | undefined {
    const focusable = entityManager.getComponent<UiFocusable>(entity, UiFocusable);
    if (focusable !== undefined) return focusable;
    return entityManager.getComponent<UiTextField>(entity, UiTextField) === undefined ? undefined : TEXT_FIELD_FOCUS;
}

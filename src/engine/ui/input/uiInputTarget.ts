import type {Entity, EntityManager} from "../../core";
import {UiInteractable} from "./uiInteractable";

export function acceptsUiInput(entityManager: EntityManager, entity: Entity): boolean {
    if (!entityManager.exists(entity) || !entityManager.isEnabled(entity)) return false;
    return entityManager.getComponent<UiInteractable>(entity, UiInteractable)?.disabled !== true;
}

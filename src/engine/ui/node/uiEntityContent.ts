import type {Entity, EntityManager} from "../../core";
import {UiBox} from "./uiBox";
import type {UiContentBox} from "./uiContentBox";
import {UiLayout} from "./uiLayout";
import {UiRect} from "./uiRect";

export function measuredContentOf(entityManager: EntityManager, entity: Entity, content: UiContentBox): UiContentBox {
    const rect = entityManager.getComponent<UiRect>(entity, UiRect);
    const layout = entityManager.getComponent<UiLayout>(entity, UiLayout);
    const box = entityManager.getComponent<UiBox>(entity, UiBox);
    if (rect === undefined) return content.measure(0, 0, 0, 0, layout, box);
    return content.measure(rect.x, rect.y, rect.width, rect.height, layout, box);
}

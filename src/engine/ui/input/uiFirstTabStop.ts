import {NULL_ENTITY} from "../../core";
import type {Entity, EntityManager} from "../../core";
import {focusSettingsOf} from "./uiFocusability";
import {TREE_ORDER_TAB_INDEX} from "./uiFocusable";
import {acceptsUiInput} from "./uiInputTarget";
import {tabRank} from "./uiTabOrder";
import {NOT_IN_TREE} from "../node/uiTreeIndex";
import type {UiTreeIndex} from "../node/uiTreeIndex";

export function firstTabStopWithin(entityManager: EntityManager, tree: UiTreeIndex, entity: Entity): Entity {
    const start = tree.indexOf(entity);
    if (start === NOT_IN_TREE) return NULL_ENTITY;
    let stop: Entity = NULL_ENTITY;
    let stopRank = Number.POSITIVE_INFINITY;
    const end = tree.subtreeEnd[start];
    for (let node = start; node < end; node++) {
        const candidate = tree.entities[node];
        const settings = focusSettingsOf(entityManager, candidate);
        if (settings === undefined || settings.tabIndex < TREE_ORDER_TAB_INDEX || !acceptsUiInput(entityManager, candidate)) continue;
        const rank = tabRank(settings.tabIndex);
        if (stop !== NULL_ENTITY && rank >= stopRank) continue;
        stop = candidate;
        stopRank = rank;
    }
    return stop;
}

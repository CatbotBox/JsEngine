import {NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import {PointerButton} from "../../input/pointerButton";
import {childEntitiesOf} from "../../scene/sceneHierarchy";
import {UiEvents} from "../input/uiEvents";
import type {UiContextMenuEvent} from "../input/uiEvents";
import {UiList} from "./uiList";
import {UiListRow} from "./uiListRow";
import {listRowUnder} from "./uiListRowUnder";
import {UiListSelection} from "./uiListSelection";
import {UiRect} from "../node/uiRect";
import {isRowIndex, NO_ROW_INDEX} from "./uiRowIndex";

export class UiListContextRow {
    public index = NO_ROW_INDEX;
    public x = 0;
    public y = 0;
}

function shownRowEntity(world: World, list: Entity, index: number): Entity {
    const entityManager = world.entityManager;
    const children = childEntitiesOf(world, list);
    for (let i = 0; i < children.length; i++) {
        const row = entityManager.getComponent<UiListRow>(children[i], UiListRow);
        if (row !== undefined && row.list === list && row.index === index && entityManager.isEnabled(children[i])) return children[i];
    }
    return NULL_ENTITY;
}

function insideVertically(rect: Readonly<UiRect>, within: Readonly<UiRect>): boolean {
    return rect.y >= within.y && rect.y + rect.height <= within.y + within.height;
}

export function listContextRowOf(world: World, event: UiContextMenuEvent, found: UiListContextRow): UiListContextRow {
    found.index = NO_ROW_INDEX;
    found.x = event.x;
    found.y = event.y;
    const entityManager = world.entityManager;
    const list = event.target;
    if (!entityManager.exists(list) || entityManager.getComponent<UiList>(list, UiList) === undefined) return found;
    if (world.resources.getOrCreate(UiEvents).clicked(list, PointerButton.Right)) {
        const row = listRowUnder(world, list, event.origin);
        if (row !== NULL_ENTITY) found.index = entityManager.getComponent<UiListRow>(row, UiListRow)!.index;
        return found;
    }
    const cursor = entityManager.getComponent<UiListSelection>(list, UiListSelection)?.cursor ?? NO_ROW_INDEX;
    if (!isRowIndex(cursor, entityManager.getComponent<UiList>(list, UiList)!.rowCount)) return found;
    found.index = cursor;
    const row = shownRowEntity(world, list, cursor);
    const rowRect = row === NULL_ENTITY ? undefined : entityManager.getComponent<UiRect>(row, UiRect);
    const listRect = entityManager.getComponent<UiRect>(list, UiRect);
    if (rowRect === undefined || listRect === undefined || !insideVertically(rowRect, listRect)) return found;
    found.x = rowRect.x;
    found.y = rowRect.y + rowRect.height;
    return found;
}

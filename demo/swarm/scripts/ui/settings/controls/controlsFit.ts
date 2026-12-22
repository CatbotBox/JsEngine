import type {Entity, World} from "@jsengine/engine/core";
import {UiRect, UiSize} from "@jsengine/engine/ui";

const NOT_LAID_OUT = 0;
const ROWS_AROUND_LIST = 7;
const MIN_LIST_ROWS = 3;

export function fitControlsList(world: World, screen: Entity, list: Entity, controlRows: number): void {
    const screenRows = world.entityManager.getComponent<UiRect>(screen, UiRect)?.height ?? NOT_LAID_OUT, size = world.entityManager.getComponent<UiSize>(list, UiSize);
    if (size === undefined || screenRows <= NOT_LAID_OUT) return;
    const height = Math.max(MIN_LIST_ROWS, Math.min(controlRows, Math.floor(screenRows) - ROWS_AROUND_LIST));
    if (size.height !== height) size.height = height;
}

import type {Entity, EntityManager} from "../../core";
import type {DockDropArea, DockRect, DockStackArea} from "./dockGeometry";
import {dockStacks} from "./dockLayout";
import type {DockNode} from "./dockLayout";
import type {UiContentBox} from "../node/uiContentBox";
import {measuredContentOf} from "../node/uiEntityContent";
import {UiRect} from "../node/uiRect";
import {UiTabsState} from "./uiTabsState";

function rectOf(entityManager: EntityManager, entity: Entity): DockRect | undefined {
    if (!entityManager.exists(entity)) return undefined;
    const rect = entityManager.getComponent<UiRect>(entity, UiRect);
    return rect === undefined ? undefined : {left: rect.x, top: rect.y, width: rect.width, height: rect.height};
}

function stackArea(entityManager: EntityManager, stack: string, entity: Entity | undefined): DockStackArea[] {
    if (entity === undefined) return [];
    const rect = rectOf(entityManager, entity);
    const tabsState = entityManager.exists(entity) ? entityManager.getComponent<UiTabsState>(entity, UiTabsState) : undefined;
    const strip = tabsState === undefined ? undefined : rectOf(entityManager, tabsState.strip);
    if (rect === undefined || tabsState === undefined || strip === undefined) return [];
    const tabs = tabsState.titles.flatMap(title => rectOf(entityManager, title) ?? []);
    return [{stack, rect, strip, tabs}];
}

export function dockContentRect(entityManager: EntityManager, dock: Entity, content: UiContentBox): DockRect {
    const measured = measuredContentOf(entityManager, dock, content);
    return {left: measured.left, top: measured.top, width: measured.width, height: measured.height};
}

export function dockDropAreaOf(entityManager: EntityManager, dock: Entity, shownRoot: DockNode | undefined, nodes: ReadonlyMap<string, Entity>, content: UiContentBox): DockDropArea {
    const stacks = dockStacks(shownRoot).flatMap(stack => stackArea(entityManager, stack.id, nodes.get(stack.id)));
    return {root: dockContentRect(entityManager, dock, content), stacks};
}
